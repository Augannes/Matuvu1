"""Espace client: a client only ever sees records attached to their own client profile."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.session import get_db
from ..models import (Claim, Client, ClientFundEntry, Document, Order, Parcel, Payment, Quote, Reservation,
                      ServiceRequest)
from ..repositories.crud import to_dict
from ..schemas.entities import ClientClaimIn, ClientPaymentIn, ClientRequestIn, MessageIn, ProfileIn, ReasonIn
from ..security.deps import Auth, require_client
from ..services import documents, logistics, orders, stock
from ..services.errors import BusinessError
from ..services.uploads import save_upload

router = APIRouter()


def _own(db: Session, model, obj_id: int, client: Client):
    obj = db.get(model, obj_id)
    if obj is None or getattr(obj, "client_id", None) != client.id:
        raise BusinessError("not_found", status=404)
    return obj


def _list(db: Session, model, client: Client, order_col=None):
    col = order_col if order_col is not None else model.id.desc()
    return [to_dict(o) for o in db.execute(select(model).where(model.client_id == client.id).order_by(col)).unique().scalars()]


def _quote_dict(db: Session, q: Quote) -> dict:
    orders.refresh_expiry(db, q)
    return to_dict(q, {"lines": [to_dict(ln) for ln in q.lines]})


@router.get("/dashboard")
def dashboard(ctx=Depends(require_client), db: Session = Depends(get_db)):
    _, client = ctx
    my_orders = db.execute(select(Order).where(Order.client_id == client.id)).scalars().all()
    return {
        "client": to_dict(client),
        "counts": {
            "requests": len(_list(db, ServiceRequest, client)),
            "quotes_to_review": db.query(Quote).filter(Quote.client_id == client.id, Quote.status == "sent").count(),
            "orders_open": sum(1 for o in my_orders if o.status not in ("delivered", "closed", "cancelled")),
            "parcels_ready": db.query(Parcel).filter(Parcel.client_id == client.id, Parcel.status == "ready").count(),
            "claims_open": db.query(Claim).filter(Claim.client_id == client.id,
                                                  Claim.status.in_(("open", "in_progress"))).count(),
        },
        "balance_due_cents": sum(o.total_cents - o.paid_cents for o in my_orders if o.status != "cancelled"),
        "recent_orders": [to_dict(o) for o in sorted(my_orders, key=lambda o: o.id, reverse=True)[:5]],
    }


# ------------------------------------------------------------------ requests & quotes
@router.get("/requests")
def my_requests(ctx=Depends(require_client), db: Session = Depends(get_db)):
    return _list(db, ServiceRequest, ctx[1])


@router.post("/requests", status_code=201)
def new_request(body: ClientRequestIn, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    req = orders.create_request(db, client, channel="web", user_id=auth.user.id, **body.model_dump())
    db.commit()
    return to_dict(req)


@router.get("/quotes")
def my_quotes(ctx=Depends(require_client), db: Session = Depends(get_db)):
    rows = db.execute(select(Quote).where(Quote.client_id == ctx[1].id, Quote.status != "draft")
                      .order_by(Quote.id.desc())).unique().scalars().all()
    out = [_quote_dict(db, q) for q in rows]
    db.commit()
    return out


def _own_quote(db: Session, qid: int, client: Client) -> Quote:
    q = _own(db, Quote, qid, client)
    if q.status == "draft":
        raise BusinessError("not_found", status=404)
    return q


@router.post("/quotes/{qid}/accept")
def accept(qid: int, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    order = orders.accept_quote(db, _own_quote(db, qid, client), user_id=auth.user.id)
    db.commit()
    return to_dict(order)


@router.post("/quotes/{qid}/reject")
def reject(qid: int, body: ReasonIn, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    q = orders.reject_quote(db, _own_quote(db, qid, client), user_id=auth.user.id, reason=body.reason)
    db.commit()
    return to_dict(q)


@router.post("/quotes/{qid}/pdf")
def quote_pdf(qid: int, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    doc = documents.quote_pdf(db, _own_quote(db, qid, client), auth.user.id)
    db.commit()
    return to_dict(doc)


# ------------------------------------------------------------------ orders, payments, parcels
@router.get("/orders")
def my_orders(ctx=Depends(require_client), db: Session = Depends(get_db)):
    return _list(db, Order, ctx[1])


@router.post("/orders/{oid}/invoice")
def invoice(oid: int, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    doc = documents.invoice_pdf(db, _own(db, Order, oid, client), auth.user.id)
    db.commit()
    return to_dict(doc)


@router.get("/payments")
def my_payments(ctx=Depends(require_client), db: Session = Depends(get_db)):
    return _list(db, Payment, ctx[1])


@router.post("/payments", status_code=201)
def declare_payment(body: ClientPaymentIn, ctx=Depends(require_client), db: Session = Depends(get_db)):
    """The client declares a transfer (MonCash, NatCash, virement…); staff confirms it after verification."""
    auth, client = ctx
    order = _own(db, Order, body.order_id, client)
    p = orders.record_payment(db, client=client, order=order, amount_cents=body.amount_cents, method=body.method,
                              reference=body.reference, user_id=auth.user.id, status="pending", notes=body.notes,
                              proof_id=body.proof_id)
    db.commit()
    return to_dict(p)


@router.post("/uploads", status_code=201)
async def upload(file: UploadFile = File(...), ctx=Depends(require_client), db: Session = Depends(get_db)):
    data = await file.read(10 * 1024 * 1024 + 1)
    up = save_upload(db, data=data, original_name=file.filename or "file", purpose="client",
                     owner_user_id=ctx[0].user.id)
    db.commit()
    return {"id": up.id, "name": up.original_name}


@router.get("/parcels")
def my_parcels(ctx=Depends(require_client), db: Session = Depends(get_db)):
    rows = db.execute(select(Parcel).where(Parcel.client_id == ctx[1].id).order_by(Parcel.id.desc())).unique().scalars()
    return [to_dict(p, {"events": [to_dict(e) for e in p.events if e.is_public]}) for p in rows]


@router.get("/funds")
def my_funds(ctx=Depends(require_client), db: Session = Depends(get_db)):
    client = ctx[1]
    return {"balance_cents": orders.fund_balance(db, client_id=client.id),
            "entries": _list(db, ClientFundEntry, client)}


# ------------------------------------------------------------------ reservations
@router.get("/reservations")
def my_reservations(ctx=Depends(require_client), db: Session = Depends(get_db)):
    rows = db.execute(select(Reservation).where(Reservation.client_id == ctx[1].id)
                      .order_by(Reservation.id.desc())).unique().scalars()
    return [to_dict(r, {"product_name": r.product.name, "price_cents": r.product.price_cents}) for r in rows]


@router.post("/reservations/{rid}/cancel")
def cancel_reservation(rid: int, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    r = _own(db, Reservation, rid, client)
    stock.set_reservation_status(db, r, "cancelled", user_id=auth.user.id)
    db.commit()
    return to_dict(r)


# ------------------------------------------------------------------ documents
@router.get("/documents")
def my_documents(ctx=Depends(require_client), db: Session = Depends(get_db)):
    rows = db.execute(select(Document).where(Document.client_id == ctx[1].id, Document.kind != "label")
                      .order_by(Document.id.desc())).scalars()
    return [to_dict(d) for d in rows]


@router.get("/documents/{did}/download")
def download(did: int, ctx=Depends(require_client), db: Session = Depends(get_db)):
    d = _own(db, Document, did, ctx[1])
    path = documents.document_path(d)
    if not path.exists():
        raise BusinessError("document.file_missing", status=404)
    return FileResponse(path, media_type="application/pdf", filename=path.name)


# ------------------------------------------------------------------ claims
@router.get("/claims")
def my_claims(ctx=Depends(require_client), db: Session = Depends(get_db)):
    rows = db.execute(select(Claim).where(Claim.client_id == ctx[1].id).order_by(Claim.id.desc())).unique().scalars()
    return [to_dict(c, {"messages": [to_dict(m) for m in c.messages]}) for c in rows]


@router.post("/claims", status_code=201)
def new_claim(body: ClientClaimIn, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    if body.order_id:
        _own(db, Order, body.order_id, client)
    if body.parcel_id:
        _own(db, Parcel, body.parcel_id, client)
    c = logistics.create_claim(db, client=client, author_name=client.full_name, user_id=auth.user.id,
                               **body.model_dump())
    db.commit()
    return to_dict(c, {"messages": [to_dict(m) for m in c.messages]})


@router.post("/claims/{cid}/messages")
def claim_message(cid: int, body: MessageIn, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    c = logistics.add_claim_message(db, _own(db, Claim, cid, client), body=body.body, author_name=client.full_name,
                                    user_id=auth.user.id, is_staff=False)
    db.commit()
    return to_dict(c, {"messages": [to_dict(m) for m in c.messages]})


# ------------------------------------------------------------------ profile
@router.get("/profile")
def profile(ctx=Depends(require_client)):
    return to_dict(ctx[1])


@router.put("/profile")
def update_profile(body: ProfileIn, ctx=Depends(require_client), db: Session = Depends(get_db)):
    auth, client = ctx
    data = body.model_dump(exclude_none=True)
    lang = data.pop("language", None)
    for k, v in data.items():
        setattr(client, k, v)
    if "full_name" in data:
        auth.user.full_name = data["full_name"]
    if "phone" in data:
        auth.user.phone = data["phone"]
    if lang:
        client.preferred_language = lang
        auth.user.language = lang
    db.commit()
    return to_dict(client)
