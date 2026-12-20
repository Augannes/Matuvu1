"""First-run initialisation: system roles and the setup wizard."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.base import utcnow
from ..models import ExchangeRate, Role, User
from ..security.passwords import hash_password, password_problems
from ..security.permissions import ALL_PERMISSIONS, DEFAULT_ROLES
from . import audit, settings_service
from .errors import BusinessError


def ensure_roles(db: Session) -> None:
    for code, spec in DEFAULT_ROLES.items():
        role = db.execute(select(Role).where(Role.code == code)).scalar_one_or_none()
        if role is None:
            db.add(Role(code=code, name=spec["name"], permissions=list(spec["permissions"]), is_system=True,
                        is_staff=spec["is_staff"]))
        elif code == "admin":
            role.permissions = list(ALL_PERMISSIONS)
    db.flush()


def role_by_code(db: Session, code: str) -> Role:
    role = db.execute(select(Role).where(Role.code == code)).scalar_one_or_none()
    if role is None:
        ensure_roles(db)
        role = db.execute(select(Role).where(Role.code == code)).scalar_one()
    return role


def complete_setup(db: Session, *, company: dict, pricing: dict | None, admin: dict, rate_x10000: int | None,
                   load_demo: bool, ip: str | None) -> User:
    if settings_service.is_setup_complete(db):
        raise BusinessError("setup.already_done", status=409)
    problems = password_problems(admin["password"])
    if problems:
        raise BusinessError(problems[0])
    email = admin["email"].strip().lower()
    if db.execute(select(User).where(User.email == email)).scalar_one_or_none():
        raise BusinessError("user.email_taken")
    ensure_roles(db)
    settings_service.put(db, "company", company)
    if pricing:
        settings_service.put(db, "pricing", pricing)
    if rate_x10000:
        db.add(ExchangeRate(currency="USD", rate_x10000=rate_x10000, source="manual"))
    user = User(email=email, full_name=admin["full_name"].strip(), phone=admin.get("phone"),
                password_hash=hash_password(admin["password"]), role_id=role_by_code(db, "admin").id,
                language=company.get("default_language", "fr"))
    db.add(user)
    db.flush()
    settings_service.put(db, "setup", {"completed": True, "completed_at": utcnow().isoformat(timespec="seconds")})
    audit.record(db, "security", "setup.completed", user_id=user.id, ip=ip)
    if load_demo:
        from .demo import load_demo_data

        load_demo_data(db, user_id=user.id)
    return user
