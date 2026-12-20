"""Back-office: requests, quotes, orders, payments, client funds."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database.session import get_db
from ..models import Client, ClientFundEntry, Order, Parcel, Payment, Quote, ServiceRequest
from ..repositories.crud import apply_search, apply_sort, get_or_404, paginate, to_dict
from ..schemas.entities import (FundMovementIn, OrderStatusIn, OrderUpdateIn, PaymentIn, PurchaseIn, QuoteIn,
                                ReasonIn, RequestIn, RequestUpdateIn)
from ..security.deps import Auth, require_perm
from ..services import documents, orders, settings_service
from ..services.errors import BusinessError

router = APIRouter()


def _filtered(model, q, status, client_id, search):
    stmt = apply_search(select(model), model, q, search)
    if status:
        stmt = stmt.where(model.status == status)
    if client_id:
        stmt = stmt.where(model.client_id == client_id)
    return stmt


# ------------------------------------------------------------------ requests
@router.get("/requests")
def list_requests(q: str | None = None, status: str | None = None, client_id: int | None = None, page: int = 1,
                  page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                  _: Auth = Depends(require_perm("requests.read"))):
    stmt = _filtered(ServiceRequest, q, status, client_id, ["number", "title", "product_url"])
    return paginate(db, apply_sort(stmt, ServiceRequest, sort), page=page, page_size=page_size)


@router.get("/requests/{rid}")
def get_request(rid: int, db: Session = Depends(get_db), _: Auth = Depends(require_perm("requests.read"))):
    r = get_or_404(db, ServiceRequest, rid)
    quotes = db.execute(select(Quote).where(Quote.request_id == r.id)).unique().scalars().all()
    return to_dict(r, {"quotes": [to_dict(q) for q in quotes]})


@router.post("/requests", status_code=201)
def create_request(body: RequestIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("requests.write"))):
    client = get_or_404(db, Client, body.client_id)
    data = body.model_dump(exclude={"client_id"})
    r = orders.create_request(db, client, user_id=auth.user.id, **data)
    db.commit()
    return to_dict(r)


@router.put("/requests/{rid}")
def update_request(rid: int, body: RequestUpdateIn, db: Session = Depends(get_db),
                   auth: Auth = Depends(require_perm("requests.write"))):
    r = get_or_404(db, ServiceRequest, rid)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(r, k, v)
    db.commit()
    return to_dict(r)


# ------------------------------------------------------------------ quotes
def _quote_out(db: Session, q: Quote) -> dict:
    orders.refresh_expiry(db, q)
    order = db.execute(select(Order).where(Order.quote_id == q.id)).scalar_one_or_none()
    return to_dict(q, {"lines": [to_dict(ln) for ln in q.lines], "order_id": order.id if order else None})


def _opts(body: QuoteIn) -> orders.QuoteOptions:
    return orders.QuoteOptions(foreign_shipping_cents=body.foreign_shipping_cents,
                               foreign_tax_cents=body.foreign_tax_cents, customs_cents=body.customs_cents,
                               handling_cents=body.handling_cents, discount_cents=body.discount_cents,
                               delivery_mode=body.delivery_mode, rate_x10000=body.rate_x10000, notes=body.notes)


@router.get("/quotes")
def list_quotes(q: str | None = None, status: str | None = None, client_id: int | None = None, page: int = 1,
                page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                _: Auth = Depends(require_perm("quotes.read"))):
    stmt = _filtered(Quote, q, status, client_id, ["number", "notes"])
    return paginate(db, apply_sort(stmt, Quote, sort), page=page, page_size=page_size)


@router.post("/quotes/preview")
def preview(body: QuoteIn, db: Session = Depends(get_db), _: Auth = Depends(require_perm("quotes.read"))):
    client = get_or_404(db, Client, body.client_id)
    qi, res = orders.preview_quote(db, client, [ln.model_dump() for ln in body.lines], _opts(body))
    return {"rate_x10000": qi.rate_x10000, "commission_bp": qi.commission_bp,
            "commission_fixed_cents": qi.commission_fixed_cents, "transport_rate_cents": qi.transport_rate_cents,
            **res.__dict__}


@router.get("/quotes/{qid}")
def get_quote(qid: int, db: Session = Depends(get_db), _: Auth = Depends(require_perm("quotes.read"))):
    out = _quote_out(db, get_or_404(db, Quote, qid))
    db.commit()
    return out


@router.post("/quotes", status_code=201)
def create_quote(body: QuoteIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("quotes.write"))):
    client = get_or_404(db, Client, body.client_id)
    req = get_or_404(db, ServiceRequest, body.request_id) if body.request_id else None
    if req is not None and req.client_id != client.id:
        raise BusinessError("quote.request_client_mismatch")
    q = orders.create_quote(db, client, [ln.model_dump() for ln in body.lines], _opts(body), user_id=auth.user.id,
                            request=req)
    db.commit()
    return _quote_out(db, q)


@router.put("/quotes/{qid}")
def update_quote(qid: int, body: QuoteIn, db: Session = Depends(get_db),
                 auth: Auth = Depends(require_perm("quotes.write"))):
    q = get_or_404(db, Quote, qid)
    orders.update_quote(db, q, [ln.model_dump() for ln in body.lines], _opts(body), user_id=auth.user.id)
    db.commit()
    return _quote_out(db, q)


@router.post("/quotes/{qid}/send")
def send_quote(qid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("quotes.write"))):
    q = orders.send_quote(db, get_or_404(db, Quote, qid), user_id=auth.user.id)
    db.commit()
    return _quote_out(db, q)


@router.post("/quotes/{qid}/accept")
def accept_quote(qid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("quotes.write"))):
    order = orders.accept_quote(db, get_or_404(db, Quote, qid), user_id=auth.user.id)
    db.commit()
    return to_dict(order)


@router.post("/quotes/{qid}/reject")
def reject_quote(qid: int, body: ReasonIn, db: Session = Depends(get_db),
                 auth: Auth = Depends(require_perm("quotes.write"))):
    q = orders.reject_quote(db, get_or_404(db, Quote, qid), user_id=auth.user.id, reason=body.reason)
    db.commit()
    return _quote_out(db, q)


@router.delete("/quotes/{qid}", status_code=204)
def delete_quote(qid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("quotes.write"))):
    q = get_or_404(db, Quote, qid)
    if q.status != "draft":
        raise BusinessError("quote.not_editable")
    db.delete(q)
    db.commit()


@router.post("/quotes/{qid}/pdf")
def quote_pdf(qid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("quotes.read"))):
    doc = documents.quote_pdf(db, get_or_404(db, Quote, qid), auth.user.id)
    db.commit()
    return to_dict(doc)


# ------------------------------------------------------------------ orders
@router.get("/orders")
def list_orders(q: str | None = None, status: str | None = None, client_id: int | None = None, page: int = 1,
                page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                _: Auth = Depends(require_perm("orders.read"))):
    stmt = _filtered(Order, q, status, client_id, ["number", "title", "supplier_order_ref"])
    return paginate(db, apply_sort(stmt, Order, sort), page=page, page_size=page_size)


@router.get("/orders/{oid}")
def get_order(oid: int, db: Session = Depends(get_db), _: Auth = Depends(require_perm("orders.read"))):
    o = get_or_404(db, Order, oid)
    pays = db.execute(select(Payment).where(Payment.order_id == o.id).order_by(Payment.id)).unique().scalars().all()
    parcels = db.execute(select(Parcel).where(Parcel.order_id == o.id)).unique().scalars().all()
    quote = db.get(Quote, o.quote_id) if o.quote_id else None
    return to_dict(o, {
        "payments": [to_dict(p) for p in pays],
        "parcels": [to_dict(p) for p in parcels],
        "quote": to_dict(quote, {"lines": [to_dict(ln) for ln in quote.lines]}) if quote else None,
        "fund_balance_cents": orders.fund_balance(db, order_id=o.id),
        "balance_due_cents": o.total_cents - o.paid_cents,
    })


@router.put("/orders/{oid}")
def update_order(oid: int, body: OrderUpdateIn, db: Session = Depends(get_db),
                 auth: Auth = Depends(require_perm("orders.write"))):
    o = get_or_404(db, Order, oid)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(o, k, v)
    db.commit()
    return to_dict(o)


@router.post("/orders/{oid}/purchase")
def purchase(oid: int, body: PurchaseIn, db: Session = Depends(get_db),
             auth: Auth = Depends(require_perm("orders.write"))):
    o = orders.mark_purchased(db, get_or_404(db, Order, oid), supplier_order_ref=body.supplier_order_ref,
                              purchase_amount_cents=body.purchase_amount_cents, supplier_id=body.supplier_id,
                              user_id=auth.user.id)
    db.commit()
    return to_dict(o)


@router.post("/orders/{oid}/status")
def order_status(oid: int, body: OrderStatusIn, db: Session = Depends(get_db),
                 auth: Auth = Depends(require_perm("orders.write"))):
    o = orders.set_order_status(db, get_or_404(db, Order, oid), body.status, user_id=auth.user.id)
    db.commit()
    return to_dict(o)


@router.post("/orders/{oid}/invoice")
def invoice(oid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("orders.read"))):
    doc = documents.invoice_pdf(db, get_or_404(db, Order, oid), auth.user.id)
    db.commit()
    return to_dict(doc)


# ------------------------------------------------------------------ payments
@router.get("/payments")
def list_payments(q: str | None = None, status: str | None = None, client_id: int | None = None, page: int = 1,
                  page_size: int = Query(25, le=500), sort: str | None = None, db: Session = Depends(get_db),
                  _: Auth = Depends(require_perm("payments.read"))):
    stmt = _filtered(Payment, q, status, client_id, ["number", "reference"])
    return paginate(db, apply_sort(stmt, Payment, sort), page=page, page_size=page_size)


@router.post("/payments", status_code=201)
def create_payment(body: PaymentIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("payments.write"))):
    client = get_or_404(db, Client, body.client_id)
    order = get_or_404(db, Order, body.order_id) if body.order_id else None
    if body.simulated and settings_service.get(db, "integrations")["mode"] != "demo":
        raise BusinessError("payment.simulation_requires_demo_mode")
    p = orders.record_payment(db, client=client, order=order, amount_cents=body.amount_cents, method=body.method,
                              reference=body.reference, user_id=auth.user.id, notes=body.notes,
                              is_simulated=body.simulated, proof_id=body.proof_id)
    db.commit()
    return to_dict(p)


@router.post("/payments/{pid}/confirm")
def confirm_payment(pid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("payments.write"))):
    p = orders.confirm_payment(db, get_or_404(db, Payment, pid), user_id=auth.user.id)
    db.commit()
    return to_dict(p)


@router.post("/payments/{pid}/reject")
def reject_payment(pid: int, body: ReasonIn, db: Session = Depends(get_db),
                   auth: Auth = Depends(require_perm("payments.write"))):
    p = orders.reject_payment(db, get_or_404(db, Payment, pid), user_id=auth.user.id, reason=body.reason)
    db.commit()
    return to_dict(p)


@router.post("/payments/{pid}/receipt")
def receipt(pid: int, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("payments.read"))):
    p = get_or_404(db, Payment, pid)
    if p.status != "confirmed":
        raise BusinessError("payment.not_confirmed")
    doc = documents.receipt_pdf(db, p, auth.user.id)
    db.commit()
    return to_dict(doc)


# ------------------------------------------------------------------ client funds
@router.get("/funds")
def list_funds(q: str | None = None, client_id: int | None = None, page: int = 1, page_size: int = Query(25, le=500),
               db: Session = Depends(get_db), _: Auth = Depends(require_perm("funds.read"))):
    stmt = apply_search(select(ClientFundEntry), ClientFundEntry, q, ["number", "reference", "description"])
    if client_id:
        stmt = stmt.where(ClientFundEntry.client_id == client_id)
    return paginate(db, stmt.order_by(ClientFundEntry.id.desc()), page=page, page_size=page_size)


@router.get("/funds/balances")
def fund_balances(db: Session = Depends(get_db), _: Auth = Depends(require_perm("funds.read"))):
    rows = db.execute(select(Client.id, Client.code, Client.full_name, func.sum(ClientFundEntry.amount_cents))
                      .join(ClientFundEntry, ClientFundEntry.client_id == Client.id)
                      .group_by(Client.id).order_by(func.sum(ClientFundEntry.amount_cents).desc())).all()
    return {"total_cents": orders.fund_balance(db),
            "clients": [{"client_id": i, "code": c, "name": n, "balance_cents": int(b or 0)} for i, c, n, b in rows]}


@router.post("/funds", status_code=201)
def fund_movement(body: FundMovementIn, db: Session = Depends(get_db), auth: Auth = Depends(require_perm("funds.write"))):
    client = get_or_404(db, Client, body.client_id)
    order = get_or_404(db, Order, body.order_id) if body.order_id else None
    e = orders.fund_movement(db, client=client, kind=body.kind, amount_cents=body.amount_cents, order=order,
                             reference=body.reference, description=body.description, user_id=auth.user.id)
    db.commit()
    return to_dict(e)
