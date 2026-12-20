"""Back-office: dashboard, master data, users & permissions, settings, reports, exports, backups, audit."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.session import get_db
from ..models import (AuditLog, Client, ContactMessage, Document, ExchangeRate, Expense, Forwarder, Notification,
                      Product, Revenue, Role, Supplier, Upload, User)
from ..repositories.crud import apply_search, crud_router, get_or_404, paginate, to_dict
from ..schemas.entities import (BackupSettingsIn, ClientIn, CompanyIn, ContactStatusIn, ExpenseIn, ForwarderIn,
                                IntegrationsIn, PricingIn, ProductIn, RateIn, RestoreIn, RevenueIn, RoleUpdateIn,
                                SupplierIn, UserCreateIn, UserUpdateIn)
from ..security import sessions
from ..security.deps import Auth, client_ip, require_perm, require_staff
from ..security.passwords import hash_password, password_problems
from ..security.permissions import ALL_PERMISSIONS
from ..services import audit, backups, demo, documents, exports, external, orders, reports, settings_service, stock
from ..services.errors import BusinessError
from ..services.uploads import save_upload, upload_path

router = APIRouter()


# ------------------------------------------------------------------ dashboard
@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), _: Auth = Depends(require_perm("dashboard.read"))):
    return reports.dashboard(db)


# ------------------------------------------------------------------ master data (generic CRUD)
router.include_router(crud_router(model=Client, schema=ClientIn, perm="clients", entity="client",
                                  search=["code", "full_name", "company_name", "email", "phone"],
                                  filters=["client_type", "is_active"], number_kind="client", deletable=True),
                      prefix="/clients")
router.include_router(crud_router(model=Supplier, schema=SupplierIn, perm="suppliers", entity="supplier",
                                  search=["name", "country", "website"], filters=["kind", "is_active"]),
                      prefix="/suppliers")
router.include_router(crud_router(model=Forwarder, schema=ForwarderIn, perm="forwarders", entity="forwarder",
                                  search=["name", "city"], filters=["is_active"]), prefix="/forwarders")
router.include_router(crud_router(model=Expense, schema=ExpenseIn, perm="expenses", entity="expense",
                                  search=["number", "description", "payee", "reference"], filters=["category"],
                                  number_kind="expense", default_sort="-date"), prefix="/expenses")
router.include_router(crud_router(model=Revenue, schema=RevenueIn, perm="revenues", entity="revenue",
                                  search=["number", "description"], filters=["category"], number_kind="revenue",
                                  deletable=False, default_sort="-date"), prefix="/revenues")


def _product_out(p: Product) -> dict:
    return to_dict(p, {"available": stock.available(p)})


@router.get("/products")
def list_products(q: str | None = None, category: str | None = None, page: int = 1, page_size: int = Query(25, le=500),
                  db: Session = Depends(get_db), _: Auth = Depends(require_perm("stock.read"))):
    stmt = apply_search(select(Product), Product, q, ["sku", "name", "color"])
    if category:
        stmt = stmt.where(Product.category == category)
    return paginate(db, stmt.order_by(Product.id.desc()), page=page, page_size=page_size, serializer=_product_out)


@router.get("/products/{pid}")
def get_product(pid: int, db: Session = Depends(get_db), _: Auth = Depends(require_perm("stock.read"))):
    return _product_out(get_or_404(db, Product, pid))


@router.post("/products", status_code=201)
def create_product(body: ProductIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("stock.write"))):
    if db.execute(select(Product).where(Product.sku == body.sku)).scalar_one_or_none():
        raise BusinessError("product.sku_taken", status=409)
    p = Product(**body.model_dump(), quantity=0)
    db.add(p)
    db.flush()
    audit.record(db, "data", "product.create", user_id=auth.user.id, entity="product", entity_id=p.id)
    db.commit()
    return _product_out(p)


@router.put("/products/{pid}")
def update_product(pid: int, body: ProductIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("stock.write"))):
    p = get_or_404(db, Product, pid)
    other = db.execute(select(Product).where(Product.sku == body.sku, Product.id != pid)).scalar_one_or_none()
    if other:
        raise BusinessError("product.sku_taken", status=409)
    for k, v in body.model_dump().items():
        setattr(p, k, v)
    db.commit()
    return _product_out(p)


@router.get("/messages")
def list_messages(page: int = 1, page_size: int = Query(25, le=500), status: str | None = None,
                  db: Session = Depends(get_db), _: Auth = Depends(require_perm("messages.read"))):
    stmt = select(ContactMessage)
    if status:
        stmt = stmt.where(ContactMessage.status == status)
    return paginate(db, stmt.order_by(ContactMessage.id.desc()), page=page, page_size=page_size)


@router.post("/messages/{mid}/status")
def message_status(mid: int, body: ContactStatusIn, db: Session = Depends(get_db),
                   _: Auth = Depends(require_perm("messages.write"))):
    m = get_or_404(db, ContactMessage, mid)
    m.status = body.status
    db.commit()
    return to_dict(m)


# ------------------------------------------------------------------ uploads & documents
@router.post("/uploads", status_code=201)
async def upload(file: UploadFile = File(...), purpose: str = Query("attachment", max_length=40),
                 db: Session = Depends(get_db), auth: Auth = Depends(require_staff)):
    data = await file.read(10 * 1024 * 1024 + 1)
    public = purpose in ("product", "logo")
    up = save_upload(db, data=data, original_name=file.filename or "file", purpose=purpose,
                     owner_user_id=auth.user.id, images_only=public, is_public=public)
    db.commit()
    return {"id": up.id, "name": up.original_name, "content_type": up.content_type}


@router.get("/files/{upload_id}")
def get_file(upload_id: int, db: Session = Depends(get_db), _: Auth = Depends(require_staff)):
    up = get_or_404(db, Upload, upload_id)
    return FileResponse(upload_path(up), media_type=up.content_type, filename=up.original_name)


@router.get("/documents")
def list_documents(q: str | None = None, kind: str | None = None, client_id: int | None = None, page: int = 1,
                   page_size: int = Query(25, le=500), db: Session = Depends(get_db),
                   _: Auth = Depends(require_staff)):
    stmt = apply_search(select(Document), Document, q, ["number", "title"])
    if kind:
        stmt = stmt.where(Document.kind == kind)
    if client_id:
        stmt = stmt.where(Document.client_id == client_id)
    return paginate(db, stmt.order_by(Document.id.desc()), page=page, page_size=page_size)


@router.get("/documents/{did}/download")
def download_document(did: int, db: Session = Depends(get_db), _: Auth = Depends(require_staff)):
    d = get_or_404(db, Document, did)
    path = documents.document_path(d)
    if not path.exists():
        raise BusinessError("document.file_missing", status=404)
    return FileResponse(path, media_type="application/pdf", filename=path.name)


# ------------------------------------------------------------------ notifications
@router.get("/notifications")
def list_notifications(status: str | None = None, page: int = 1, page_size: int = Query(25, le=500),
                       db: Session = Depends(get_db), _: Auth = Depends(require_staff)):
    stmt = select(Notification)
    if status:
        stmt = stmt.where(Notification.status == status)
    return paginate(db, stmt.order_by(Notification.id.desc()), page=page, page_size=page_size)


@router.post("/notifications/{nid}/sent")
def notification_sent(nid: int, db: Session = Depends(get_db), _: Auth = Depends(require_staff)):
    n = get_or_404(db, Notification, nid)
    if n.status == "pending":
        n.status = "sent_manual"
    db.commit()
    return to_dict(n)


# ------------------------------------------------------------------ users & roles
def _user_out(u: User) -> dict:
    return to_dict(u, {"role_code": u.role.code, "role_name": u.role.name})


@router.get("/users")
def list_users(q: str | None = None, staff_only: bool = True, page: int = 1, page_size: int = Query(25, le=500),
               db: Session = Depends(get_db), _: Auth = Depends(require_perm("users.read"))):
    stmt = apply_search(select(User), User, q, ["email", "full_name", "phone"])
    if staff_only:
        stmt = stmt.join(Role).where(Role.is_staff.is_(True))
    return paginate(db, stmt.order_by(User.id), page=page, page_size=page_size, serializer=_user_out)


def _check_role_assignment(db: Session, auth: Auth, role_id: int) -> Role:
    role = get_or_404(db, Role, role_id)
    if role.code == "admin" and auth.user.role.code != "admin":
        raise BusinessError("perm.admin_only", status=403)
    return role


@router.post("/users", status_code=201)
def create_user(body: UserCreateIn, request: Request, db: Session = Depends(get_db),
                auth: Auth = Depends(require_perm("users.write"))):
    _check_role_assignment(db, auth, body.role_id)
    problems = password_problems(body.password)
    if problems:
        raise BusinessError(problems[0])
    if db.execute(select(User).where(User.email == body.email.lower())).scalar_one_or_none():
        raise BusinessError("user.email_taken", status=409)
    u = User(email=body.email.lower(), full_name=body.full_name, phone=body.phone, role_id=body.role_id,
             password_hash=hash_password(body.password), language=body.language, must_change_password=True)
    db.add(u)
    db.flush()
    audit.record(db, "security", "user.create", user_id=auth.user.id, entity="user", entity_id=u.id, ip=client_ip(request))
    db.commit()
    return _user_out(u)


@router.put("/users/{uid}")
def update_user(uid: int, body: UserUpdateIn, request: Request, db: Session = Depends(get_db),
                auth: Auth = Depends(require_perm("users.write"))):
    u = get_or_404(db, User, uid)
    data = body.model_dump(exclude_unset=True)
    if u.role.code == "admin" and auth.user.role.code != "admin":
        raise BusinessError("perm.admin_only", status=403)
    if "role_id" in data and data["role_id"] is not None:
        _check_role_assignment(db, auth, data["role_id"])
    if u.id == auth.user.id and (data.get("is_active") is False or
                                 ("role_id" in data and data["role_id"] != u.role_id)):
        raise BusinessError("user.cannot_demote_self")
    if "password" in data and data["password"]:
        problems = password_problems(data["password"])
        if problems:
            raise BusinessError(problems[0])
        u.password_hash = hash_password(data.pop("password"))
        u.must_change_password = True
        u.locked_until = None
        sessions.destroy_all_for_user(db, u.id)
        audit.record(db, "security", "user.password_reset", user_id=auth.user.id, entity="user", entity_id=u.id,
                     ip=client_ip(request))
    data.pop("password", None)
    for k, v in data.items():
        setattr(u, k, v)
    if data.get("is_active") is False:
        sessions.destroy_all_for_user(db, u.id)
    audit.record(db, "security", "user.update", user_id=auth.user.id, entity="user", entity_id=u.id,
                 details={k: v for k, v in data.items()})
    db.commit()
    return _user_out(u)


@router.get("/roles")
def list_roles(db: Session = Depends(get_db), _: Auth = Depends(require_perm("users.read"))):
    return {"roles": [to_dict(r) for r in db.execute(select(Role).order_by(Role.id)).scalars()],
            "all_permissions": ALL_PERMISSIONS}


@router.put("/roles/{rid}")
def update_role(rid: int, body: RoleUpdateIn, request: Request, db: Session = Depends(get_db),
                auth: Auth = Depends(require_perm("roles.write"))):
    role = get_or_404(db, Role, rid)
    if role.code in ("admin", "client"):
        raise BusinessError("role.locked")
    unknown = set(body.permissions) - set(ALL_PERMISSIONS)
    if unknown:
        raise BusinessError("role.unknown_permission")
    role.permissions = sorted(set(body.permissions))
    if body.name:
        role.name = body.name
    audit.record(db, "security", "role.update", user_id=auth.user.id, entity="role", entity_id=role.id,
                 details={"permissions": role.permissions}, ip=client_ip(request))
    db.commit()
    return to_dict(role)


# ------------------------------------------------------------------ settings
@router.get("/settings")
def get_settings(db: Session = Depends(get_db), _: Auth = Depends(require_staff)):
    rates = db.execute(select(ExchangeRate).order_by(ExchangeRate.id.desc()).limit(20)).scalars().all()
    return {k: settings_service.get(db, k) for k in ("company", "pricing", "integrations", "backup")} | {
        "rate_x10000": settings_service.current_rate_x10000(db), "rates": [to_dict(r) for r in rates],
        "integration_status": external.integration_status(db), "has_demo_data": demo.has_demo_data(db)}


def _put(db: Session, auth: Auth, key: str, values: dict) -> dict:
    out = settings_service.put(db, key, values)
    audit.record(db, "system", f"settings.{key}", user_id=auth.user.id, details=values)
    db.commit()
    return out


@router.put("/settings/company")
def put_company(body: CompanyIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("settings.write"))):
    return _put(db, auth, "company", body.model_dump(exclude_unset=True))


@router.put("/settings/pricing")
def put_pricing(body: PricingIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("settings.write"))):
    return _put(db, auth, "pricing", body.model_dump(exclude_unset=True, exclude_none=True))


@router.put("/settings/integrations")
def put_integrations(body: IntegrationsIn, db: Session = Depends(get_db),
                     auth: Auth = Depends(require_perm("settings.write"))):
    return _put(db, auth, "integrations", body.model_dump(exclude_unset=True))


@router.put("/settings/backup")
def put_backup(body: BackupSettingsIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("settings.write"))):
    return _put(db, auth, "backup", body.model_dump(exclude_unset=True, exclude_none=True))


@router.post("/settings/logo")
async def put_logo(file: UploadFile = File(...), db: Session = Depends(get_db),
                   auth: Auth = Depends(require_perm("settings.write"))):
    data = await file.read(10 * 1024 * 1024 + 1)
    up = save_upload(db, data=data, original_name=file.filename or "logo", purpose="logo", owner_user_id=auth.user.id,
                     images_only=True, is_public=True)
    settings_service.put(db, "company", {"logo_upload_id": up.id})
    audit.record(db, "system", "settings.logo", user_id=auth.user.id)
    db.commit()
    return {"logo_upload_id": up.id}


@router.post("/settings/rates", status_code=201)
def add_rate(body: RateIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("settings.write"))):
    r = ExchangeRate(currency="USD", rate_x10000=body.rate_x10000, source="manual", recorded_by=auth.user.id)
    db.add(r)
    audit.record(db, "finance", "rate.manual", user_id=auth.user.id, details={"rate_x10000": body.rate_x10000})
    db.commit()
    return to_dict(r)


@router.post("/settings/rates/refresh")
def refresh_rate(db: Session = Depends(get_db), auth: Auth = Depends(require_perm("settings.write"))):
    r = external.refresh_exchange_rate(db, auth.user.id)
    audit.record(db, "finance", "rate.refresh", user_id=auth.user.id, details={"source": r.source})
    db.commit()
    return to_dict(r)


@router.post("/settings/demo")
def load_demo(db: Session = Depends(get_db), auth: Auth = Depends(require_perm("settings.write"))):
    out = demo.load_demo_data(db, user_id=auth.user.id)
    db.commit()
    return out


@router.delete("/settings/demo")
def delete_demo(db: Session = Depends(get_db), auth: Auth = Depends(require_perm("settings.write"))):
    out = demo.delete_demo_data(db, user_id=auth.user.id)
    db.commit()
    return out


# ------------------------------------------------------------------ reports & exports
def _period(start: date | None, end: date | None) -> tuple[date, date]:
    today = date.today()
    return start or today.replace(day=1), end or today


@router.get("/reports/financial")
def financial(start: date | None = None, end: date | None = None, db: Session = Depends(get_db),
              _: Auth = Depends(require_perm("reports.read"))):
    s, e = _period(start, end)
    if e < s:
        raise BusinessError("report.invalid_period")
    return reports.financial_report(db, s, e)


@router.get("/reports/financial/export")
def financial_export(fmt: str = Query("pdf", pattern="^(pdf|xlsx|csv)$"), start: date | None = None,
                     end: date | None = None, db: Session = Depends(get_db),
                     auth: Auth = Depends(require_perm("reports.export"))):
    s, e = _period(start, end)
    report = reports.financial_report(db, s, e)
    audit.record(db, "finance", "report.export", user_id=auth.user.id, details={"fmt": fmt, "start": str(s), "end": str(e)})
    if fmt == "pdf":
        doc = documents.report_pdf(db, report, auth.user.id)
        db.commit()
        return FileResponse(documents.document_path(doc), media_type="application/pdf",
                            filename=f"MATUVU-rapport-{s}-{e}.pdf")
    headers, rows = exports.report_rows(report)
    db.commit()
    return _export_response(fmt, f"MATUVU-rapport-{s}-{e}", "Rapport", headers, rows)


def _export_response(fmt: str, base: str, title: str, headers: list, rows: list) -> Response:
    from ..config import runtime

    if fmt == "csv":
        data, mime, ext = exports.to_csv(headers, rows), "text/csv; charset=utf-8", "csv"
    else:
        data, mime, ext = (exports.to_xlsx(title, headers, rows),
                           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx")
    name = f"{base}.{ext}"
    (runtime.require_paths().exports / name).write_bytes(data)
    return Response(content=data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/exports/{entity}")
def export_entity(entity: str, fmt: str = Query("xlsx", pattern="^(xlsx|csv)$"), db: Session = Depends(get_db),
                  auth: Auth = Depends(require_perm("reports.export"))):
    if entity not in exports.SPECS:
        raise BusinessError("export.unknown_entity", status=404)
    perm = {"funds": "funds.read", "products": "stock.read"}.get(entity, f"{entity}.read")
    if not auth.can(perm):
        raise BusinessError(f"perm.missing:{perm}", status=403)
    headers, rows = exports.rows_for(db, entity)
    audit.record(db, "data", "export", user_id=auth.user.id, details={"entity": entity, "fmt": fmt, "rows": len(rows)})
    db.commit()
    return _export_response(fmt, f"MATUVU-{entity}-{date.today()}", entity, headers, rows)


# ------------------------------------------------------------------ backups
@router.get("/backups")
def list_backups(_: Auth = Depends(require_perm("backups.read"))):
    return backups.list_backups()


@router.post("/backups", status_code=201)
def create_backup(db: Session = Depends(get_db), auth: Auth = Depends(require_perm("backups.write"))):
    info = backups.create_backup("manual")
    audit.record(db, "system", "backup.create", user_id=auth.user.id, details={"name": info["name"]})
    db.commit()
    return info


@router.get("/backups/{name}/download")
def download_backup(name: str, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("backups.write"))):
    path = backups.backup_file(name)
    audit.record(db, "security", "backup.download", user_id=auth.user.id, details={"name": name})
    db.commit()
    return FileResponse(path, media_type="application/zip", filename=name)


@router.post("/backups/{name}/verify")
def verify_backup(name: str, _: Auth = Depends(require_perm("backups.read"))):
    mf = backups.verify(backups.backup_file(name))
    return {"valid": True, "version": mf.get("version"), "files": len(mf.get("files", {})),
            "created_at": mf.get("created_at"), "db_revision": mf.get("db_revision")}


@router.post("/backups/import", status_code=201)
async def import_backup(file: UploadFile = File(...), db: Session = Depends(get_db),
                        auth: Auth = Depends(require_perm("backups.write"))):
    data = await file.read(2 * 1024 * 1024 * 1024)
    info = backups.import_backup(data, file.filename or "backup.zip")
    audit.record(db, "system", "backup.import", user_id=auth.user.id, details={"name": info["name"]})
    db.commit()
    return info


@router.post("/backups/restore")
def restore_backup(body: RestoreIn, request: Request, db: Session = Depends(get_db),
                   auth: Auth = Depends(require_perm("backups.restore"))):
    if body.confirmation.strip().upper() != "RESTAURER":
        raise BusinessError("backup.confirmation_required")
    user_id = auth.user.id
    db.close()  # release this request's connection before the database file is replaced
    out = backups.restore(body.name)
    from ..database.session import db_session

    with db_session() as db:
        audit.record(db, "security", "backup.restore", user_id=None, ip=client_ip(request),
                     details={"name": body.name, "by_user_id": user_id, "safety_backup": out["safety_backup"]})
    return out


@router.delete("/backups/{name}", status_code=204)
def delete_backup(name: str, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("backups.restore"))):
    backups.delete_backup(name)
    audit.record(db, "system", "backup.delete", user_id=auth.user.id, details={"name": name})
    db.commit()


# ------------------------------------------------------------------ audit
@router.get("/audit")
def audit_log(category: str | None = None, page: int = 1, page_size: int = Query(50, le=500),
              db: Session = Depends(get_db), _: Auth = Depends(require_perm("audit.read"))):
    stmt = select(AuditLog)
    if category:
        stmt = stmt.where(AuditLog.category == category)
    users = {u.id: u.full_name for u in db.execute(select(User)).scalars()}
    return paginate(db, stmt.order_by(AuditLog.id.desc()), page=page, page_size=page_size,
                    serializer=lambda a: to_dict(a, {"user_name": users.get(a.user_id)}))


@router.get("/lookup/clients")
def lookup_clients(q: str | None = None, db: Session = Depends(get_db), _: Auth = Depends(require_staff)):
    stmt = apply_search(select(Client), Client, q, ["code", "full_name", "phone", "email", "company_name"])
    rows = db.execute(stmt.where(Client.is_active.is_(True)).order_by(Client.full_name).limit(30)).scalars()
    return [{"id": c.id, "code": c.code, "full_name": c.full_name, "client_type": c.client_type, "phone": c.phone,
             "address": c.address, "fund_balance_cents": orders.fund_balance(db, client_id=c.id)} for c in rows]
