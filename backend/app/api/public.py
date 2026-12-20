"""Public website endpoints (no authentication required)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..config import runtime
from ..database.session import get_db
from ..models import Client, ContactMessage, Parcel, Product, Upload
from ..repositories.crud import get_or_404, iso_utc, paginate, to_dict
from ..schemas.entities import ContactIn, EstimateIn, PublicRequestIn, ReservationIn, SetupIn
from ..security.deps import Auth, client_ip, optional_auth
from ..services import bootstrap, external, orders, settings_service, stock
from ..services.errors import BusinessError
from ..services.uploads import save_upload, upload_path
from ..version import VERSION

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok", "version": VERSION}


@router.get("/meta")
def meta(db: Session = Depends(get_db)):
    company = settings_service.get(db, "company")
    pricing = settings_service.get(db, "pricing")
    return {
        "version": VERSION,
        "setup_complete": settings_service.is_setup_complete(db),
        "demo_runtime": runtime.demo_mode,
        "integrations": external.integration_status(db),
        "company": {k: company.get(k) for k in ("name", "tagline", "address", "city", "phone", "whatsapp", "email",
                                                "website", "opening_hours", "legal_notes", "default_language",
                                                "legal_name", "nif")}
                   | {"has_logo": bool(company.get("logo_upload_id"))},
        "pricing": pricing,
        "rate_x10000": settings_service.current_rate_x10000(db),
    }


@router.get("/logo")
def logo(db: Session = Depends(get_db)):
    up_id = settings_service.get(db, "company").get("logo_upload_id")
    up = db.get(Upload, up_id) if up_id else None
    if up is None or not upload_path(up).exists():
        raise BusinessError("not_found", status=404)
    return FileResponse(upload_path(up), media_type=up.content_type, headers={"Cache-Control": "no-cache"})


@router.post("/setup", status_code=201)
def setup(body: SetupIn, request: Request, db: Session = Depends(get_db)):
    from .auth import _set_cookies, me_payload
    from ..security import sessions
    from ..security.deps import Auth
    from ..security.permissions import ALL_PERMISSIONS

    user = bootstrap.complete_setup(
        db, company=body.company.model_dump(exclude_none=True),
        pricing=body.pricing.model_dump(exclude_none=True) if body.pricing else None,
        admin=body.admin.model_dump(), rate_x10000=body.rate_x10000, load_demo=body.load_demo,
        ip=client_ip(request))
    token, csrf = sessions.create_session(db, user, client_ip(request), request.headers.get("user-agent"))
    db.commit()
    from fastapi.responses import JSONResponse

    sess, _ = sessions.resolve(db, token)
    resp = JSONResponse(me_payload(db, Auth(user=user, session=sess, permissions=set(ALL_PERMISSIONS))),
                        status_code=201)
    _set_cookies(resp, token, csrf)
    return resp


@router.post("/estimate")
def estimate(body: EstimateIn, db: Session = Depends(get_db)):
    """Tariff simulator (nothing is saved)."""
    fake = Client(code="SIM", full_name="Simulation", client_type=body.client_type)
    qi, res = orders.preview_quote(db, fake, [{"description": "Article", "quantity": body.quantity,
                                               "unit_price_cents": body.price_usd_cents, "currency": "USD",
                                               "unit_weight_lb_x100": body.weight_lb_x100}],
                                   orders.QuoteOptions(delivery_mode=body.delivery_mode))
    return {"rate_x10000": qi.rate_x10000, **{k: getattr(res, k) for k in (
        "merchandise_cents", "commission_cents", "transport_cents", "billed_weight_lb", "delivery_cents",
        "handling_cents", "client_funds_cents", "service_cents", "total_cents")}}


# ----------------------------------------------------------------- boutique
def _product_public(p: Product) -> dict:
    return {"id": p.id, "sku": p.sku, "name": p.name, "description": p.description, "category": p.category,
            "size": p.size, "color": p.color, "price_cents": p.price_cents, "available": stock.available(p),
            "image_id": p.image_id}


@router.get("/products")
def products(q: str | None = None, category: str | None = None, page: int = 1, page_size: int = 24,
             db: Session = Depends(get_db)):
    stmt = select(Product).where(Product.is_published.is_(True), Product.is_active.is_(True))
    if category:
        stmt = stmt.where(Product.category == category)
    if q:
        stmt = stmt.where(or_(Product.name.ilike(f"%{q}%"), Product.description.ilike(f"%{q}%")))
    return paginate(db, stmt.order_by(Product.created_at.desc()), page=max(1, page), page_size=min(page_size, 100),
                    serializer=_product_public)


@router.get("/products/{pid}")
def product(pid: int, db: Session = Depends(get_db)):
    p = get_or_404(db, Product, pid)
    if not (p.is_published and p.is_active):
        raise BusinessError("not_found", status=404)
    return _product_public(p)


@router.get("/files/{upload_id}")
def public_file(upload_id: int, db: Session = Depends(get_db)):
    """Product images and logo only (uploads flagged public)."""
    up = get_or_404(db, Upload, upload_id)
    if not up.is_public:
        raise BusinessError("not_found", status=404)
    return FileResponse(upload_path(up), media_type=up.content_type)


# ----------------------------------------------------------------- forms
def _find_or_create_client(db: Session, *, full_name: str, email: str | None, phone: str, client_type: str,
                           language: str) -> Client:
    conds = [Client.phone == phone]
    if email:
        conds.append(Client.email == email.lower())
    client = db.execute(select(Client).where(or_(*conds)).order_by(Client.id).limit(1)).scalar_one_or_none()
    if client:
        return client
    return orders.create_client(db, full_name=full_name, client_type=client_type, email=email.lower() if email else None,
                                phone=phone, whatsapp=phone, preferred_language=language)


@router.post("/requests", status_code=201)
def public_request(body: PublicRequestIn, db: Session = Depends(get_db), auth: Auth | None = Depends(optional_auth)):
    if not settings_service.is_setup_complete(db):
        raise BusinessError("setup.required", status=409)
    client = None
    if auth is not None:
        client = db.execute(select(Client).where(Client.user_id == auth.user.id)).scalar_one_or_none()
    if client is None:
        client = _find_or_create_client(db, full_name=body.full_name, email=body.email, phone=body.phone,
                                        client_type=body.client_type, language=body.language)
    req = orders.create_request(db, client, title=body.title, description=body.description,
                                product_url=body.product_url, quantity=body.quantity,
                                estimated_price_cents=body.estimated_price_cents, delivery_mode=body.delivery_mode,
                                channel="web", attachment_id=body.attachment_id)
    hours = settings_service.get(db, "pricing")["quote_response_hours"]
    db.commit()
    return {"number": req.number, "response_hours": hours}


@router.post("/uploads", status_code=201)
async def public_upload(file: UploadFile = File(...), db: Session = Depends(get_db),
                        auth: Auth | None = Depends(optional_auth)):
    data = await file.read(10 * 1024 * 1024 + 1)
    up = save_upload(db, data=data, original_name=file.filename or "photo", purpose="request",
                     owner_user_id=auth.user.id if auth else None, images_only=True)
    db.commit()
    return {"id": up.id, "name": up.original_name}


@router.post("/reservations", status_code=201)
def public_reservation(body: ReservationIn, db: Session = Depends(get_db), auth: Auth | None = Depends(optional_auth)):
    p = get_or_404(db, Product, body.product_id)
    if not (p.is_published and p.is_active):
        raise BusinessError("not_found", status=404)
    client = None
    if auth is not None:
        client = db.execute(select(Client).where(Client.user_id == auth.user.id)).scalar_one_or_none()
    r = stock.create_reservation(db, product=p, quantity=body.quantity, contact_name=body.contact_name,
                                 contact_phone=body.contact_phone, client=client, notes=body.notes, user_id=None)
    db.commit()
    return {"number": r.number, "expires_at": iso_utc(r.expires_at)}


@router.get("/tracking/{code}")
def tracking(code: str, db: Session = Depends(get_db)):
    code = code.strip().upper()
    parcel = db.execute(select(Parcel).where(or_(Parcel.code == code, Parcel.carrier_tracking == code))).scalar_one_or_none()
    if parcel is None:
        raise BusinessError("tracking.not_found", status=404)
    return {
        "code": parcel.code, "status": parcel.status,
        "description": parcel.description[:40] + ("…" if len(parcel.description) > 40 else ""),
        "storage_free_until": iso_utc(parcel.storage_free_until),
        "events": [{"status": e.status, "location": e.location, "note": e.note, "at": iso_utc(e.created_at)}
                   for e in parcel.events if e.is_public],
    }


@router.post("/contact", status_code=201)
def contact(body: ContactIn, db: Session = Depends(get_db)):
    msg = ContactMessage(**body.model_dump())
    db.add(msg)
    db.commit()
    return to_dict(msg) | {"ok": True}
