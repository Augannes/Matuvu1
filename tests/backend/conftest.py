"""Shared fixtures: every test gets a fresh, isolated MATUVU data folder (tmp_path)."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

ADMIN_EMAIL = "admin@matuvu-test.ht"
ADMIN_PASSWORD = "Test-Admin-Password-2026"


@pytest.fixture
def home(tmp_path, monkeypatch):
    from backend.app.config import runtime
    from backend.app.database.session import dispose_engine

    monkeypatch.setenv("MATUVU_HOME", str(tmp_path))
    dispose_engine()
    runtime.configure(tmp_path)
    runtime.demo_mode = False
    yield tmp_path
    dispose_engine()
    runtime.paths = None


class Api:
    """TestClient wrapper that sends the CSRF header like the real frontend does."""

    def __init__(self, client: TestClient):
        self.c = client

    def _headers(self, extra=None):
        h = dict(extra or {})
        tok = self.c.cookies.get("matuvu_csrf")
        if tok:
            h["X-CSRF-Token"] = tok
        return h

    def get(self, url, **kw):
        return self.c.get(url, **kw)

    def post(self, url, json=None, **kw):
        return self.c.post(url, json=json, headers=self._headers(kw.pop("headers", None)), **kw)

    def put(self, url, json=None, **kw):
        return self.c.put(url, json=json, headers=self._headers(kw.pop("headers", None)), **kw)

    def delete(self, url, **kw):
        return self.c.delete(url, headers=self._headers(kw.pop("headers", None)), **kw)

    def ok(self, method, url, status=None, **kw):
        r = getattr(self, method)(url, **kw)
        expected = status or (200, 201, 204)
        expected = (expected,) if isinstance(expected, int) else expected
        assert r.status_code in expected, f"{method.upper()} {url} -> {r.status_code} {r.text}"
        return r.json() if r.content and r.headers.get("content-type", "").startswith("application/json") else r


@pytest.fixture
def app(home):
    from backend.app.main import create_app

    return create_app()


@pytest.fixture
def anon(app):
    with TestClient(app, base_url="http://127.0.0.1:8080") as c:
        yield Api(c)


SETUP_BODY = {
    "company": {"name": "MATUVU", "city": "Port-au-Prince", "phone": "+509 3700 0000"},
    "admin": {"full_name": "Admin Test", "email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
    "rate_x10000": 1_305_000,
}


@pytest.fixture
def admin(app):
    """A client logged in as the administrator created by the setup wizard."""
    with TestClient(app, base_url="http://127.0.0.1:8080") as c:
        api = Api(c)
        api.ok("post", "/api/setup", json=SETUP_BODY, status=201)
        yield api


@pytest.fixture
def new_client(admin):
    def make(client_type="individual", name="Client Test"):
        return admin.ok("post", "/api/admin/clients", json={"full_name": name, "client_type": client_type,
                                                            "phone": "+509 3111 2222"}, status=201)
    return make


def make_quote(admin, client_id, *, price=5000, weight=150, qty=1, delivery="pickup", **extra):
    body = {"client_id": client_id, "delivery_mode": delivery,
            "lines": [{"description": "Article test", "quantity": qty, "unit_price_cents": price,
                       "currency": "USD", "unit_weight_lb_x100": weight}], **extra}
    return admin.ok("post", "/api/admin/quotes", json=body, status=201)


def make_order(admin, client_id, **kw):
    q = make_quote(admin, client_id, **kw)
    admin.ok("post", f"/api/admin/quotes/{q['id']}/send")
    o = admin.ok("post", f"/api/admin/quotes/{q['id']}/accept")
    return q, o
