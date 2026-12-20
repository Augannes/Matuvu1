"""Back-office: parcels, deliveries, claims, stock, direct sales, reservations."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.session import get_db
from ..models import Claim, Client, Delivery, Order, Parcel, Product, Reservation, Sale, StockMovement
from ..repositories.crud import apply_search, apply_sort, get_or_404, paginate, to_dict
from ..schemas.entities import (ClaimIn, ClaimStatusIn, DeliveryCompleteIn, DeliveryIn, DeliveryUpdateIn, MessageIn,
                                ParcelIn, ParcelReceiveIn, ParcelStatusIn, ParcelUpdateIn, ReservationIn,
                                ReservationStatusIn, SaleIn, StockAdjustIn)
from ..security.deps import Auth, require_perm
from ..services import documents, logistics, stock
from ..services.errors import BusinessError

router = APIRouter()


def _list(db, model, q, search, status=None, client_id=None, page=1, page_size=25, sort=None, serializer=to_dict):
    stmt = apply_search(select(model), model, q, search)
    if status:
        stmt = stmt.where(model.status == status)
    if client_id:
        stmt = stmt.where(model.client_id == client_id)
    return paginate(db, apply_sort(stmt, model, sort), page=page, page_size=page_size, serializer=serializer)


# ------------------------------------------------------------------ parcels
def _parcel_out(db: Session, p: Parcel) -> dict:
    return to_dict(p, {"events": [to_dict(e) for e in p.events], "storage": logistics.storage_status(db, p)})


@router.get("/parcels")
def list_parcels(q: str | None = None, status: str | None = None, client_id: int | None = None, page: int = 1,
                 page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                 _: Auth = Depends(require_perm("parcels.read"))):
    return _list(db, Parcel, q, ["code", "description", "carrier_tracking", "shelf"], status, client_id, page,
                 page_size, sort)


@router.get("/parcels/{pid}")
def get_parcel(pid: int, db: Session = Depends(get_db), _: Auth = Depends(require_perm("parcels.read"))):
    return _parcel_out(db, get_or_404(db, Parcel, pid))


@router.post("/parcels", status_code=201)
def create_parcel(body: ParcelIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("parcels.write"))):
    client = get_or_404(db, Client, body.client_id)
    order = get_or_404(db, Order, body.order_id) if body.order_id else None
    p = logistics.create_parcel(db, client=client, order=order, user_id=auth.user.id,
                                **body.model_dump(exclude={"client_id", "order_id"}))
    db.commit()
    return _parcel_out(db, p)


@router.put("/parcels/{pid}")
def update_parcel(pid: int, body: ParcelUpdateIn, db: Session = Depends(get_db),
                  auth: Auth = Depends(require_perm("parcels.write"))):
    p = get_or_404(db, Parcel, pid)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    db.commit()
    return _parcel_out(db, p)


@router.post("/parcels/{pid}/status")
def parcel_status(pid: int, body: ParcelStatusIn, db: Session = Depends(get_db),
                  auth: Auth = Depends(require_perm("parcels.write"))):
    p = logistics.update_parcel_status(db, get_or_404(db, Parcel, pid), body.status, location=body.location,
                                       note=body.note, user_id=auth.user.id, is_public=body.is_public)
    db.commit()
    return _parcel_out(db, p)


@router.post("/parcels/{pid}/receive")
def receive(pid: int, body: ParcelReceiveIn, db: Session = Depends(get_db),
            auth: Auth = Depends(require_perm("parcels.write"))):
    p = logistics.receive_parcel(db, get_or_404(db, Parcel, pid), user_id=auth.user.id, **body.model_dump())
    db.commit()
    return _parcel_out(db, p)


@router.post("/parcels/{pid}/label")
def label(pid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("parcels.read"))):
    doc = documents.parcel_label_pdf(db, get_or_404(db, Parcel, pid), auth.user.id)
    db.commit()
    return to_dict(doc)


# ------------------------------------------------------------------ deliveries
@router.get("/deliveries")
def list_deliveries(q: str | None = None, status: str | None = None, client_id: int | None = None, page: int = 1,
                    page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                    _: Auth = Depends(require_perm("deliveries.read"))):
    return _list(db, Delivery, q, ["number", "address", "courier", "recipient_name"], status, client_id, page,
                 page_size, sort)


@router.post("/deliveries", status_code=201)
def create_delivery(body: DeliveryIn, db: Session = Depends(get_db),
                    auth: Auth = Depends(require_perm("deliveries.write"))):
    client = get_or_404(db, Client, body.client_id)
    parcel = get_or_404(db, Parcel, body.parcel_id) if body.parcel_id else None
    order = get_or_404(db, Order, body.order_id) if body.order_id else None
    if parcel and parcel.client_id != client.id:
        raise BusinessError("parcel.client_mismatch")
    d = logistics.create_delivery(db, client=client, parcel=parcel, order=order, user_id=auth.user.id,
                                  **body.model_dump(exclude={"client_id", "parcel_id", "order_id"}))
    db.commit()
    return to_dict(d)


@router.put("/deliveries/{did}")
def update_delivery(did: int, body: DeliveryUpdateIn, db: Session = Depends(get_db),
                    auth: Auth = Depends(require_perm("deliveries.write"))):
    d = get_or_404(db, Delivery, did)
    if d.status in ("delivered", "cancelled"):
        raise BusinessError("delivery.closed")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(d, k, v)
    db.commit()
    return to_dict(d)


@router.post("/deliveries/{did}/complete")
def complete_delivery(did: int, body: DeliveryCompleteIn, db: Session = Depends(get_db),
                      auth: Auth = Depends(require_perm("deliveries.write"))):
    d = logistics.complete_delivery(db, get_or_404(db, Delivery, did), user_id=auth.user.id, **body.model_dump())
    db.commit()
    return to_dict(d)


@router.post("/deliveries/{did}/note")
def delivery_note(did: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("deliveries.read"))):
    doc = documents.delivery_note_pdf(db, get_or_404(db, Delivery, did), auth.user.id)
    db.commit()
    return to_dict(doc)


# ------------------------------------------------------------------ claims
def _claim_out(c: Claim) -> dict:
    return to_dict(c, {"messages": [to_dict(m) for m in c.messages]})


@router.get("/claims")
def list_claims(q: str | None = None, status: str | None = None, client_id: int | None = None, page: int = 1,
                page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                _: Auth = Depends(require_perm("claims.read"))):
    return _list(db, Claim, q, ["number", "subject", "description"], status, client_id, page, page_size, sort)


@router.get("/claims/{cid}")
def get_claim(cid: int, db: Session = Depends(get_db), _: Auth = Depends(require_perm("claims.read"))):
    return _claim_out(get_or_404(db, Claim, cid))


@router.post("/claims", status_code=201)
def create_claim(body: ClaimIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("claims.write"))):
    client = get_or_404(db, Client, body.client_id)
    c = logistics.create_claim(db, client=client, author_name=auth.user.full_name, user_id=auth.user.id, is_staff=True,
                               **body.model_dump(exclude={"client_id"}))
    db.commit()
    return _claim_out(c)


@router.post("/claims/{cid}/messages")
def claim_message(cid: int, body: MessageIn, db: Session = Depends(get_db),
                  auth: Auth = Depends(require_perm("claims.write"))):
    c = logistics.add_claim_message(db, get_or_404(db, Claim, cid), body=body.body, author_name=auth.user.full_name,
                                    user_id=auth.user.id, is_staff=True)
    db.commit()
    return _claim_out(c)


@router.post("/claims/{cid}/status")
def claim_status(cid: int, body: ClaimStatusIn, db: Session = Depends(get_db),
                 auth: Auth = Depends(require_perm("claims.write"))):
    c = get_or_404(db, Claim, cid)
    if body.assigned_to is not None:
        c.assigned_to = body.assigned_to
    logistics.set_claim_status(db, c, body.status, resolution=body.resolution, user_id=auth.user.id)
    db.commit()
    return _claim_out(c)


# ------------------------------------------------------------------ stock
@router.post("/products/{pid}/stock")
def adjust(pid: int, body: StockAdjustIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("stock.write"))):
    p = stock.adjust_stock(db, get_or_404(db, Product, pid), kind=body.kind, quantity=body.quantity,
                           reason=body.reason, user_id=auth.user.id)
    db.commit()
    return to_dict(p, {"available": stock.available(p)})


@router.get("/stock-movements")
def movements(product_id: int | None = None, page: int = 1, page_size: int = Query(50, le=500),
              db: Session = Depends(get_db), _: Auth = Depends(require_perm("stock.read"))):
    stmt = select(StockMovement)
    if product_id:
        stmt = stmt.where(StockMovement.product_id == product_id)
    return paginate(db, stmt.order_by(StockMovement.id.desc()), page=page, page_size=page_size)


# ------------------------------------------------------------------ sales
def _sale_out(s: Sale) -> dict:
    return to_dict(s, {"lines": [to_dict(ln) for ln in s.lines]})


@router.get("/sales")
def list_sales(q: str | None = None, page: int = 1, page_size: int = Query(25, le=500), sort: str | None = None,
               db: Session = Depends(get_db), _: Auth = Depends(require_perm("sales.read"))):
    return _list(db, Sale, q, ["number", "customer_name", "payment_reference"], page=page, page_size=page_size,
                 sort=sort, serializer=_sale_out)


@router.post("/sales", status_code=201)
def create_sale(body: SaleIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("sales.write"))):
    s = stock.create_sale(db, items=[i.model_dump() for i in body.items], client_id=body.client_id,
                          customer_name=body.customer_name, payment_method=body.payment_method,
                          payment_reference=body.payment_reference, user_id=auth.user.id)
    db.commit()
    return _sale_out(s)


@router.post("/sales/{sid}/receipt")
def sale_receipt(sid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("sales.read"))):
    doc = documents.sale_receipt_pdf(db, get_or_404(db, Sale, sid), auth.user.id)
    db.commit()
    return to_dict(doc)


# ------------------------------------------------------------------ reservations
def _res_out(r: Reservation) -> dict:
    return to_dict(r, {"product_name": r.product.name, "price_cents": r.product.price_cents})


@router.get("/reservations")
def list_reservations(q: str | None = None, status: str | None = None, page: int = 1,
                      page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                      _: Auth = Depends(require_perm("reservations.read"))):
    stock.expire_reservations(db)
    db.commit()
    return _list(db, Reservation, q, ["number", "contact_name", "contact_phone"], status, None, page, page_size, sort,
                 serializer=_res_out)


@router.post("/reservations", status_code=201)
def create_reservation(body: ReservationIn, db: Session = Depends(get_db),
                       auth: Auth = Depends(require_perm("reservations.write"))):
    client = get_or_404(db, Client, body.client_id) if body.client_id else None
    r = stock.create_reservation(db, product=get_or_404(db, Product, body.product_id), quantity=body.quantity,
                                 contact_name=body.contact_name, contact_phone=body.contact_phone, client=client,
                                 notes=body.notes, user_id=auth.user.id)
    db.commit()
    return _res_out(r)


@router.post("/reservations/{rid}/status")
def reservation_status(rid: int, body: ReservationStatusIn, db: Session = Depends(get_db),
                       auth: Auth = Depends(require_perm("reservations.write"))):
    if body.status == "collected" and not auth.can("sales.write"):
        raise BusinessError("perm.missing:sales.write", status=403)
    r = stock.set_reservation_status(db, get_or_404(db, Reservation, rid), body.status, user_id=auth.user.id,
                                     payment_method=body.payment_method)
    db.commit()
    return _res_out(r)
