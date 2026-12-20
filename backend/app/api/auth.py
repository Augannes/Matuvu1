from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.base import utcnow
from ..database.session import get_db
from ..models import Client, User
from ..schemas.entities import LoginIn, PasswordChangeIn, RegisterIn
from ..security import sessions
from ..security.deps import Auth, client_ip, optional_auth, require_auth
from ..security.passwords import hash_password, needs_rehash, password_problems, verify_password
from ..services import audit, settings_service
from ..services.bootstrap import role_by_code
from ..services.errors import BusinessError
from ..services.orders import create_client

router = APIRouter()
MAX_ATTEMPTS = 5
LOCK_MINUTES = 15


def _set_cookies(response: Response, token: str, csrf: str) -> None:
    response.set_cookie(sessions.SESSION_COOKIE, token, httponly=True, samesite="lax", path="/")
    response.set_cookie(sessions.CSRF_COOKIE, csrf, httponly=False, samesite="lax", path="/")


def me_payload(db: Session, auth: Auth) -> dict:
    u = auth.user
    client = db.execute(select(Client).where(Client.user_id == u.id)).scalar_one_or_none()
    return {
        "authenticated": True,
        "id": u.id, "email": u.email, "full_name": u.full_name, "phone": u.phone, "language": u.language,
        "role": {"id": u.role.id, "code": u.role.code, "name": u.role.name},
        "is_staff": auth.is_staff, "permissions": sorted(auth.permissions),
        "must_change_password": u.must_change_password,
        "client": {"id": client.id, "code": client.code, "client_type": client.client_type} if client else None,
        "csrf_token": auth.session.csrf_token,
    }


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    ip = client_ip(request)
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    now = utcnow()
    if user and user.locked_until and user.locked_until > now:
        audit.record(db, "security", "login.locked", user_id=user.id, ip=ip)
        db.commit()
        raise HTTPException(status_code=423, detail="auth.locked")
    if user is None or not user.is_active or not verify_password(user.password_hash, body.password):
        if user is not None:
            user.failed_attempts += 1
            if user.failed_attempts >= MAX_ATTEMPTS:
                user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
                user.failed_attempts = 0
        audit.record(db, "security", "login.failed", user_id=user.id if user else None, ip=ip,
                     details={"email": email[:190]})
        db.commit()
        raise HTTPException(status_code=401, detail="auth.invalid_credentials")
    user.failed_attempts = 0
    user.locked_until = None
    user.last_login_at = now
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    token, csrf = sessions.create_session(db, user, ip, request.headers.get("user-agent"))
    audit.record(db, "security", "login.success", user_id=user.id, ip=ip)
    db.commit()
    _set_cookies(response, token, csrf)
    sess, _ = sessions.resolve(db, token)
    from ..security.permissions import ALL_PERMISSIONS

    perms = set(ALL_PERMISSIONS) if user.role.code == "admin" else set(user.role.permissions or [])
    return me_payload(db, Auth(user=user, session=sess, permissions=perms))


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db),
           auth: Auth | None = Depends(optional_auth)):
    sessions.destroy(db, request.cookies.get(sessions.SESSION_COOKIE))
    if auth:
        audit.record(db, "security", "logout", user_id=auth.user.id, ip=client_ip(request))
    db.commit()
    response.delete_cookie(sessions.SESSION_COOKIE, path="/")
    response.delete_cookie(sessions.CSRF_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(db: Session = Depends(get_db), auth: Auth | None = Depends(optional_auth)):
    if auth is None:
        return {"authenticated": False}
    return me_payload(db, auth)


@router.post("/register", status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    if not settings_service.is_setup_complete(db):
        raise BusinessError("setup.required", status=409)
    problems = password_problems(body.password)
    if problems:
        raise BusinessError(problems[0])
    email = body.email.lower()
    if db.execute(select(User).where(User.email == email)).scalar_one_or_none():
        raise BusinessError("user.email_taken", status=409)
    user = User(email=email, full_name=body.full_name, phone=body.phone, password_hash=hash_password(body.password),
                role_id=role_by_code(db, "client").id, language=body.language)
    db.add(user)
    db.flush()
    create_client(db, full_name=body.full_name, client_type=body.client_type, user_id=user.id, email=email,
                  phone=body.phone, whatsapp=body.whatsapp or body.phone, company_name=body.company_name,
                  address=body.address, city=body.city, preferred_language=body.language)
    ip = client_ip(request)
    audit.record(db, "security", "register", user_id=user.id, ip=ip)
    token, csrf = sessions.create_session(db, user, ip, request.headers.get("user-agent"))
    db.commit()
    _set_cookies(response, token, csrf)
    sess, _ = sessions.resolve(db, token)
    return me_payload(db, Auth(user=user, session=sess, permissions=set()))


@router.post("/password")
def change_password(body: PasswordChangeIn, request: Request, db: Session = Depends(get_db),
                    auth: Auth = Depends(require_auth)):
    if not verify_password(auth.user.password_hash, body.current_password):
        audit.record(db, "security", "password.change_failed", user_id=auth.user.id, ip=client_ip(request))
        db.commit()
        raise BusinessError("auth.invalid_current_password")
    problems = password_problems(body.new_password)
    if problems:
        raise BusinessError(problems[0])
    auth.user.password_hash = hash_password(body.new_password)
    auth.user.must_change_password = False
    sessions.destroy_all_for_user(db, auth.user.id, except_token=request.cookies.get(sessions.SESSION_COOKIE))
    audit.record(db, "security", "password.changed", user_id=auth.user.id, ip=client_ip(request))
    db.commit()
    return {"ok": True}
