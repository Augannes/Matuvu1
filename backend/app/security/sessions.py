"""Server-side sessions with HttpOnly cookie + per-session CSRF token."""
from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import runtime
from ..database.base import utcnow
from ..models import User, UserSession

SESSION_COOKIE = "matuvu_session"
CSRF_COOKIE = "matuvu_csrf"
CSRF_HEADER = "x-csrf-token"


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def create_session(db: Session, user: User, ip: str | None, user_agent: str | None) -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(32)
    now = utcnow()
    db.add(UserSession(
        token_hash=_hash(token), user_id=user.id, csrf_token=csrf, created_at=now, last_seen_at=now,
        expires_at=now + timedelta(hours=runtime.settings.session_hours), ip=ip, user_agent=(user_agent or "")[:255],
    ))
    db.execute(delete(UserSession).where(UserSession.expires_at < now))
    return token, csrf


def resolve(db: Session, token: str | None) -> tuple[UserSession, User] | None:
    if not token:
        return None
    sess = db.execute(select(UserSession).where(UserSession.token_hash == _hash(token))).scalar_one_or_none()
    now = utcnow()
    if sess is None or sess.expires_at < now:
        return None
    user = db.get(User, sess.user_id)
    if user is None or not user.is_active:
        return None
    if (now - sess.last_seen_at).total_seconds() > 300:
        sess.last_seen_at = now
        sess.expires_at = now + timedelta(hours=runtime.settings.session_hours)
        db.commit()
    return sess, user


def destroy(db: Session, token: str | None) -> None:
    if token:
        db.execute(delete(UserSession).where(UserSession.token_hash == _hash(token)))


def destroy_all_for_user(db: Session, user_id: int, except_token: str | None = None) -> None:
    stmt = delete(UserSession).where(UserSession.user_id == user_id)
    if except_token:
        stmt = stmt.where(UserSession.token_hash != _hash(except_token))
    db.execute(stmt)
