"""FastAPI dependencies: authentication, CSRF and permission checks."""
from __future__ import annotations

import hmac
from dataclasses import dataclass, field

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.session import get_db
from ..models import Client, User, UserSession
from . import sessions
from .permissions import ALL_PERMISSIONS

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@dataclass
class Auth:
    user: User
    session: UserSession
    permissions: set[str] = field(default_factory=set)

    @property
    def is_staff(self) -> bool:
        return bool(self.user.role.is_staff)

    def can(self, perm: str) -> bool:
        return perm in self.permissions


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _check_csrf(request: Request, sess: UserSession) -> None:
    if request.method in SAFE_METHODS:
        return
    header = request.headers.get(sessions.CSRF_HEADER, "")
    if not header or not hmac.compare_digest(header, sess.csrf_token):
        raise HTTPException(status_code=403, detail="csrf.invalid")


def optional_auth(request: Request, db: Session = Depends(get_db)) -> Auth | None:
    resolved = sessions.resolve(db, request.cookies.get(sessions.SESSION_COOKIE))
    if resolved is None:
        return None
    sess, user = resolved
    _check_csrf(request, sess)
    perms = set(ALL_PERMISSIONS) if user.role.code == "admin" else set(user.role.permissions or [])
    return Auth(user=user, session=sess, permissions=perms)


def require_auth(auth: Auth | None = Depends(optional_auth)) -> Auth:
    if auth is None:
        raise HTTPException(status_code=401, detail="auth.required")
    return auth


def require_staff(auth: Auth = Depends(require_auth)) -> Auth:
    if not auth.is_staff:
        raise HTTPException(status_code=403, detail="auth.forbidden")
    return auth


def require_perm(*perms: str):
    def dep(auth: Auth = Depends(require_staff)) -> Auth:
        for p in perms:
            if not auth.can(p):
                raise HTTPException(status_code=403, detail=f"perm.missing:{p}")
        return auth

    return dep


def require_client(auth: Auth = Depends(require_auth), db: Session = Depends(get_db)) -> tuple[Auth, Client]:
    client = db.execute(select(Client).where(Client.user_id == auth.user.id)).scalar_one_or_none()
    if client is None:
        raise HTTPException(status_code=403, detail="client.profile_missing")
    return auth, client
