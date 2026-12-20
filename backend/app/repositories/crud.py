"""Generic data-access helpers: serialization, filtered/paginated listing, simple CRUD routers.

Only parameterised SQLAlchemy expressions are used (no string-built SQL), which
protects against SQL injection.
"""

from datetime import date, datetime
from typing import Any, Callable, Iterable

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import Select, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database.session import get_db
from ..security.deps import Auth, require_perm
from ..services import audit

HIDDEN = {"password_hash"}


def iso_utc(v: datetime | None) -> str | None:
    """Datetimes are stored as naive UTC; expose them with an explicit 'Z'."""
    if v is None:
        return None
    return v.isoformat() + "Z" if v.tzinfo is None else v.isoformat()


def to_dict(obj: Any, extra: dict | None = None) -> dict:
    out: dict[str, Any] = {}
    for col in obj.__table__.columns:
        if col.key in HIDDEN:
            continue
        v = getattr(obj, col.key)
        if isinstance(v, datetime):
            v = iso_utc(v)
        elif isinstance(v, date):
            v = v.isoformat()
        out[col.key] = v
    client = getattr(obj, "client", None) if "client_id" in obj.__table__.columns else None
    if client is not None:
        out["client_name"] = client.full_name
        out["client_code"] = client.code
    if extra:
        out.update(extra)
    return out


def paginate(db: Session, stmt: Select, *, page: int, page_size: int,
             serializer: Callable[[Any], dict] = to_dict) -> dict:
    total = db.execute(select(func.count()).select_from(stmt.order_by(None).subquery())).scalar_one()
    rows = db.execute(stmt.limit(page_size).offset((page - 1) * page_size)).unique().scalars().all()
    return {"items": [serializer(r) for r in rows], "total": total, "page": page, "page_size": page_size}


def apply_search(stmt: Select, model, q: str | None, fields: Iterable[str]) -> Select:
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(*[getattr(model, f).ilike(like) for f in fields]))
    return stmt


def apply_sort(stmt: Select, model, sort: str | None, default: str = "-id") -> Select:
    key = sort or default
    desc = key.startswith("-")
    col = getattr(model, key.lstrip("-"), None)
    if col is None:
        col = model.id
    return stmt.order_by(col.desc() if desc else col.asc(), model.id.desc())


def get_or_404(db: Session, model, obj_id: int):
    obj = db.get(model, obj_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="not_found")
    return obj


def crud_router(*, model, schema: type[BaseModel], perm: str, entity: str, search: list[str],
                filters: list[str] | None = None, number_kind: str | None = None,
                on_create: Callable[[Session, Any, Auth], None] | None = None, deletable: bool = True,
                default_sort: str = "-id") -> APIRouter:
    """Build list/get/create/update/delete endpoints for a simple entity."""
    router = APIRouter()
    filters = filters or []

    @router.get("")
    def list_items(q: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=500),
                   sort: str | None = None, filter_field: str | None = Query(None, alias="field"),
                   filter_value: str | None = Query(None, alias="value"), db: Session = Depends(get_db),
                   _: Auth = Depends(require_perm(f"{perm}.read"))):
        stmt = apply_search(select(model), model, q, search)
        if filter_field in filters and filter_value not in (None, ""):
            col = getattr(model, filter_field)
            val: Any = filter_value
            if filter_value in ("true", "false"):
                val = filter_value == "true"
            stmt = stmt.where(col == val)
        return paginate(db, apply_sort(stmt, model, sort, default_sort), page=page, page_size=page_size)

    @router.get("/{obj_id}")
    def get_item(obj_id: int, db: Session = Depends(get_db), _: Auth = Depends(require_perm(f"{perm}.read"))):
        return to_dict(get_or_404(db, model, obj_id))

    @router.post("", status_code=201)
    def create_item(body: schema, db: Session = Depends(get_db),  # type: ignore[valid-type]
                    auth: Auth = Depends(require_perm(f"{perm}.write"))):
        data = body.model_dump()
        if number_kind:
            from ..services.numbering import next_number

            key = "code" if number_kind == "client" else "number"
            data[key] = next_number(db, number_kind, with_year=number_kind != "client")
        if "recorded_by" in model.__table__.columns:
            data["recorded_by"] = auth.user.id
        obj = model(**data)
        db.add(obj)
        try:
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(status_code=409, detail="conflict.duplicate") from exc
        if on_create:
            on_create(db, obj, auth)
        audit.record(db, "finance" if entity in ("expense", "revenue") else "data", f"{entity}.create",
                     user_id=auth.user.id, entity=entity, entity_id=obj.id)
        db.commit()
        return to_dict(obj)

    @router.put("/{obj_id}")
    def update_item(obj_id: int, body: schema, db: Session = Depends(get_db),  # type: ignore[valid-type]
                    auth: Auth = Depends(require_perm(f"{perm}.write"))):
        obj = get_or_404(db, model, obj_id)
        for k, v in body.model_dump().items():
            setattr(obj, k, v)
        try:
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(status_code=409, detail="conflict.duplicate") from exc
        audit.record(db, "finance" if entity in ("expense", "revenue") else "data", f"{entity}.update",
                     user_id=auth.user.id, entity=entity, entity_id=obj.id)
        db.commit()
        return to_dict(obj)

    if deletable:
        @router.delete("/{obj_id}", status_code=204)
        def delete_item(obj_id: int, db: Session = Depends(get_db),
                        auth: Auth = Depends(require_perm(f"{perm}.write"))):
            obj = get_or_404(db, model, obj_id)
            db.delete(obj)
            try:
                db.flush()
            except IntegrityError as exc:
                db.rollback()
                raise HTTPException(status_code=409, detail="conflict.in_use") from exc
            audit.record(db, "data", f"{entity}.delete", user_id=auth.user.id, entity=entity, entity_id=obj_id)
            db.commit()

    return router
