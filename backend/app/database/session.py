"""SQLite engine and session management.

Pragmas enabled on every connection:
  foreign_keys=ON, journal_mode=WAL, synchronous=NORMAL, busy_timeout=10s.
"""
from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from ..config import runtime

_lock = threading.RLock()
_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None


def _on_connect(dbapi_conn, _record) -> None:  # pragma: no cover - trivial
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.execute("PRAGMA journal_mode=WAL")
    cur.execute("PRAGMA synchronous=NORMAL")
    cur.execute("PRAGMA busy_timeout=10000")
    cur.close()


def build_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        engine = create_engine(url, connect_args={"check_same_thread": False, "timeout": 10}, future=True)
        event.listen(engine, "connect", _on_connect)  # SQLite-only pragmas
        return engine
    # Future server version (e.g. postgresql+psycopg://...): standard pooled engine.
    return create_engine(url, pool_pre_ping=True, future=True)


def get_engine() -> Engine:
    global _engine, _SessionLocal
    with _lock:
        if _engine is None:
            paths = runtime.require_paths()
            _engine = build_engine(paths.db_url)
            _SessionLocal = sessionmaker(bind=_engine, autoflush=True, expire_on_commit=False)
        return _engine


def dispose_engine() -> None:
    """Close all pooled connections (used before restore / at shutdown)."""
    global _engine, _SessionLocal
    with _lock:
        if _engine is not None:
            _engine.dispose()
        _engine = None
        _SessionLocal = None


def session_factory() -> sessionmaker[Session]:
    get_engine()
    assert _SessionLocal is not None
    return _SessionLocal


def get_db() -> Iterator[Session]:
    db = session_factory()()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def db_session() -> Iterator[Session]:
    db = session_factory()()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def integrity_check() -> str:
    with get_engine().connect() as conn:
        return str(conn.execute(text("PRAGMA integrity_check")).scalar())
