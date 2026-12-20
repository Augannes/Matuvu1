"""MATUVU test version — runs the real FastAPI backend inside Pyodide (WebAssembly).

The browser has no threads and no server: this module
  * adapts a few runtime details (thread pools run inline, SQLite without WAL),
  * configures MATUVU with its data folder on the browser's IndexedDB (/data),
  * creates the demo environment on first use (fictitious data, demo accounts),
  * exposes ``handle()`` which feeds one HTTP request to the ASGI app and returns the response.

No business logic lives here: everything comes from ``backend/app`` unchanged.
"""
from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

APP_ROOT = "/app"
DATA_ROOT = Path("/data/matuvu")
DEMO_PASSWORD = "demo-matuvu-2026"  # public test credentials (browser-local fictitious data only)

sys.path.insert(0, APP_ROOT)
os.environ["MATUVU_HOME"] = str(DATA_ROOT)

# --- 1. No threads in the browser: run "thread pool" work inline -----------------------------
import anyio.to_thread  # noqa: E402


async def _run_sync_inline(func, *args, abandon_on_cancel=False, cancellable=None, limiter=None):
    return func(*args)


anyio.to_thread.run_sync = _run_sync_inline

# --- 2. SQLite on the Emscripten file system: no WAL (needs shared memory) --------------------
from backend.app.database import session as _session  # noqa: E402


def _on_connect_browser(dbapi_conn, _record) -> None:
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.execute("PRAGMA journal_mode=DELETE")
    cur.execute("PRAGMA synchronous=FULL")
    cur.close()


_session._on_connect = _on_connect_browser

# --- 3. Configure and start MATUVU ----------------------------------------------------------
from backend.app.config import runtime  # noqa: E402

runtime.configure(DATA_ROOT)
runtime.demo_mode = False  # the login hint about the desktop console does not apply here

from backend.app.main import create_app  # noqa: E402
from backend.app.database.session import db_session  # noqa: E402
from backend.app.services import settings_service  # noqa: E402
from backend.app.services.demo import ensure_demo_environment  # noqa: E402

app = create_app()  # creates / migrates the database

with db_session() as _db:
    first_run = not settings_service.is_setup_complete(_db)
    if first_run:
        ensure_demo_environment(_db, DEMO_PASSWORD)
        _db.commit()


# --- 4. One HTTP request -> ASGI app -> response ---------------------------------------------
async def handle(method: str, path: str, query: str, headers: list, body) -> list:
    """Returns [status, [[name, value], ...], body bytes] (converted to JS by the caller)."""
    to_bytes = getattr(body, "to_bytes", None)  # JS Uint8Array -> bytes; None / JS null -> empty body
    payload = to_bytes() if callable(to_bytes) else b""
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method.upper(),
        "scheme": "https", "path": path, "raw_path": path.encode(), "query_string": query.encode(),
        "root_path": "", "headers": [(str(k).lower().encode("latin-1"), str(v).encode("latin-1")) for k, v in headers],
        "client": ("127.0.0.1", 0), "server": ("127.0.0.1", 443),
    }
    delivered = False

    async def receive():
        nonlocal delivered
        if not delivered:
            delivered = True
            return {"type": "http.request", "body": payload, "more_body": False}
        await asyncio.Future()  # the client never disconnects; cancelled when the response is done

    status = 500
    out_headers: list = []
    chunks: list[bytes] = []

    async def send(message):
        nonlocal status, out_headers
        if message["type"] == "http.response.start":
            status = message["status"]
            out_headers = [[k.decode("latin-1"), v.decode("latin-1")] for k, v in message.get("headers", [])]
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    await app(scope, receive, send)
    from pyodide.ffi import to_js

    return to_js([status, out_headers, b"".join(chunks)])
