"""Sales workflow: requests → quotes → orders → payments → client funds / revenues."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database.base import utcnow
from ..models import Client, ClientFundEntry, Order, Payment, Quote, QuoteLine, Revenue, ServiceRequest
from . import audit, notifications, settings_service
from .errors import BusinessError
from .numbering import next_number
from .pricing import LineInput, PricingError, QuoteInput, allocate_payment, compute_quote, split_service_revenue

ORDER_FLOW = ["pending_payment", "paid", "purchased", "shipped", "in_transit", "arrived", "ready", "delivered", "closed"]
ORDER_STATUS_LABELS = {
    "fr": {"pending_payment": "en attente de paiement", "paid": "payée", "purchased": "achetée",
           "shipped": "expédiée", "in_transit": "en transit", "arrived": "arrivée en Haïti",
           "ready": "disponible", "delivered": "remise", "closed": "clôturée", "cancelled": "annulée"},
    "ht": {"pending_payment": "ap tann peman", "paid": "peye", "purchased": "achte", "shipped": "voye",
           "in_transit": "sou wout", "arrived": "rive Ayiti", "ready": "disponib", "delivered": "remèt",
           "closed": "fèmen", "cancelled": "anile"},
    "en": {"pending_payment": "awaiting payment", "paid": "paid", "purchased": "purchased", "shipped": "shipped",
           "in_transit": "in transit", "arrived": "arrived in Haiti", "ready": "ready", "delivered": "delivered",
           "closed": "closed", "cancelled": "cancelled"},
}
PAYMENT_METHODS = {"cash", "moncash", "natcash", "card", "transfer", "cheque"}


# --------------------------------------------------------------------------- clients
def create_client(db: Session, *, full_name: str, client_type: str = "individual", user_id: int | None = None,
                  is_demo: bool = False, **fields) -> Client:
    client = Client(code=next_number(db, "client", with_year=False), full_name=full_name, client_type=client_type,
                    user_id=user_id, is_demo=is_demo, **fields)
    db.add(client)
    db.flush()
    return client


# --------------------------------------------------------------------------- requests
def create_request(db: Session, client: Client, *, title: str, user_id: int | None = None, **fields) -> ServiceRequest:
    req = ServiceRequest(number=next_number(db, "request"), client_id=client.id, title=title,
                         is_demo=client.is_demo, **fields)
    db.add(req)
    db.flush()
    audit.record(db, "data", "request.create", user_id=user_id, entity="request", entity_id=req.id)
    return req


# --------------------------------------------------------------------------- quotes
@dataclass
class QuoteOptions:
    foreign_shipping_cents: int = 0
    foreign_tax_cents: int = 0
    customs_cents: int = 0
    handling_cents: int | None = None
    discount_cents: int = 0
    delivery_mode: str = "pickup"
    rate_x10000: int | None = None
    notes: str | None = None


def _pricing_input(db: Session, client: Client, lines: list[dict], opts: QuoteOptions) -> tuple[QuoteInput, dict]:
    pricing = settings_service.get(db, "pricing")
    tier = pricing.get(client.client_type) or pricing["individual"]
    rate = opts.rate_x10000 or settings_service.current_rate_x10000(db)
    handling = pricing["handling_cents"] if opts.handling_cents is None else opts.handling_cents
    delivery = pricing["home_delivery_cents"] if opts.delivery_mode == "home" else 0
    qi = QuoteInput(
        client_type=client.client_type,
        lines=[LineInput(description=line["description"], quantity=int(line["quantity"]),
                         unit_price_cents=int(line["unit_price_cents"]), currency=line.get("currency", "USD"),
                         unit_weight_lb_x100=int(line.get("unit_weight_lb_x100") or 0)) for line in lines],
        rate_x10000=rate, commission_bp=int(tier["bp"]), commission_fixed_cents=int(tier["fixed_cents"]),
        transport_rate_cents=int(pricing["transport_per_lb_cents"]),
        foreign_shipping_cents=opts.foreign_shipping_cents, foreign_tax_cents=opts.foreign_tax_cents,
        customs_cents=opts.customs_cents, handling_cents=handling, delivery_cents=delivery,
        discount_cents=opts.discount_cents,
    )
    return qi, pricing


def preview_quote(db: Session, client: Client, lines: list[dict], opts: QuoteOptions):
    qi, _ = _pricing_input(db, client, lines, opts)
    try:
        return qi, compute_quote(qi)
    except PricingError as exc:
        raise BusinessError(str(exc)) from exc


def _apply(quote: Quote, qi: QuoteInput, res, lines: list[dict], opts: QuoteOptions) -> None:
    quote.client_type = qi.client_type
    quote.rate_x10000 = qi.rate_x10000
    quote.commission_bp = qi.commission_bp
    quote.commission_fixed_cents = qi.commission_fixed_cents
    quote.transport_rate_cents = qi.transport_rate_cents
    for attr in ("merchandise_cents", "foreign_shipping_cents", "foreign_tax_cents", "customs_cents",
                 "commission_cents", "transport_cents", "handling_cents", "delivery_cents", "discount_cents",
                 "client_funds_cents", "service_cents", "total_cents", "total_weight_lb_x100", "billed_weight_lb"):
        setattr(quote, attr, getattr(res, attr))
    quote.delivery_mode = opts.delivery_mode
    quote.notes = opts.notes
    quote.lines.clear()
    for line, total in zip(lines, res.line_totals_htg):
        quote.lines.append(QuoteLine(
            description=line["description"], product_url=line.get("product_url"), supplier_id=line.get("supplier_id"),
            quantity=int(line["quantity"]), currency=line.get("currency", "USD"),
            unit_price_cents=int(line["unit_price_cents"]),
            unit_weight_lb_x100=int(line.get("unit_weight_lb_x100") or 0), line_total_htg_cents=total))


def create_quote(db: Session, client: Client, lines: list[dict], opts: QuoteOptions, *, user_id: int | None,
                 request: ServiceRequest | None = None) -> Quote:
    qi, res = preview_quote(db, client, lines, opts)
    quote = Quote(number=next_number(db, "quote"), client_id=client.id, request_id=request.id if request else None,
                  created_by=user_id, is_demo=client.is_demo, status="draft")
    _apply(quote, qi, res, lines, opts)
    db.add(quote)
    if request is not None and request.status in ("new", "in_review"):
        request.status = "quoted"
    db.flush()
    audit.record(db, "finance", "quote.create", user_id=user_id, entity="quote", entity_id=quote.id,
                 details={"total_cents": quote.total_cents})
    return quote


def update_quote(db: Session, quote: Quote, lines: list[dict], opts: QuoteOptions, *, user_id: int | None) -> Quote:
    if quote.status != "draft":
        raise BusinessError("quote.not_editable")
    client = db.get(Client, quote.client_id)
    qi, res = preview_quote(db, client, lines, opts)
    _apply(quote, qi, res, lines, opts)
    db.flush()
    audit.record(db, "finance", "quote.update", user_id=user_id, entity="quote", entity_id=quote.id,
                 details={"total_cents": quote.total_cents})
    return quote


def refresh_expiry(db: Session, quote: Quote) -> None:
    if quote.status == "sent" and quote.valid_until and quote.valid_until < utcnow():
        quote.status = "expired"
        db.flush()


def send_quote(db: Session, quote: Quote, *, user_id: int | None) -> Quote:
    if quote.status not in ("draft", "expired"):
        raise BusinessError("quote.invalid_transition")
    hours = settings_service.get(db, "pricing")["quote_validity_hours"]
    quote.status = "sent"
    quote.sent_at = utcnow()
    quote.valid_until = quote.sent_at + timedelta(hours=int(hours))
    notifications.queue(db, quote.client, "quote_sent", "quote", quote.id, number=quote.number,
                        total=notifications.format_htg(quote.total_cents),
                        valid=quote.valid_until.strftime("%d/%m/%Y %H:%M"))
    audit.record(db, "data", "quote.send", user_id=user_id, entity="quote", entity_id=quote.id)
    return quote


def accept_quote(db: Session, quote: Quote, *, user_id: int | None) -> Order:
    refresh_expiry(db, quote)
    if quote.status != "sent":
        raise BusinessError("quote.not_acceptable" if quote.status != "expired" else "quote.expired")
    quote.status = "accepted"
    quote.decided_at = utcnow()
    title = quote.lines[0].description if quote.lines else quote.number
    if len(quote.lines) > 1:
        title = f"{title} (+{len(quote.lines) - 1})"
    supplier_id = next((ln.supplier_id for ln in quote.lines if ln.supplier_id), None)
    client = db.get(Client, quote.client_id)
    order = Order(number=next_number(db, "order"), quote_id=quote.id, client_id=quote.client_id, title=title[:200],
                  total_cents=quote.total_cents, client_funds_cents=quote.client_funds_cents,
                  service_cents=quote.service_cents, delivery_mode=quote.delivery_mode,
                  delivery_address=client.address if quote.delivery_mode == "home" else None,
                  supplier_id=supplier_id, status="pending_payment", is_demo=quote.is_demo)
    db.add(order)
    if quote.request_id:
        req = db.get(ServiceRequest, quote.request_id)
        if req:
            req.status = "accepted"
    db.flush()
    audit.record(db, "finance", "quote.accept", user_id=user_id, entity="order", entity_id=order.id,
                 details={"quote": quote.number, "total_cents": order.total_cents})
    return order


def reject_quote(db: Session, quote: Quote, *, user_id: int | None, reason: str | None = None) -> Quote:
    if quote.status not in ("sent", "draft"):
        raise BusinessError("quote.invalid_transition")
    quote.status = "rejected"
    quote.decided_at = utcnow()
    if reason:
        quote.notes = ((quote.notes or "") + f"\n[Refus] {reason}").strip()
    if quote.request_id:
        req = db.get(ServiceRequest, quote.request_id)
        if req:
            req.status = "rejected"
    audit.record(db, "data", "quote.reject", user_id=user_id, entity="quote", entity_id=quote.id)
    return quote


# --------------------------------------------------------------------------- payments
def _funds_paid_for_order(db: Session, order_id: int) -> int:
    return int(db.execute(select(func.coalesce(func.sum(Payment.fund_part_cents), 0)).where(
        Payment.order_id == order_id, Payment.status == "confirmed")).scalar_one())


def _service_components(quote: Quote | None, order: Order) -> dict[str, int]:
    if quote is None:
        return {"service": order.service_cents}
    discount = quote.discount_cents
    comps = {"commission": quote.commission_cents, "transport": quote.transport_cents,
             "handling": quote.handling_cents, "delivery": quote.delivery_cents}
    for key in ("commission", "handling", "transport", "delivery"):
        take = min(discount, comps[key])
        comps[key] -= take
        discount -= take
    return comps


def _apply_confirmed_payment(db: Session, payment: Payment, order: Order | None, user_id: int | None) -> None:
    today = date.today()
    if order is None:
        payment.fund_part_cents, payment.revenue_part_cents = 0, payment.amount_cents
        db.add(Revenue(number=next_number(db, "revenue"), date=today, category="other",
                       amount_cents=payment.amount_cents, client_id=payment.client_id, payment_id=payment.id,
                       description=f"Paiement {payment.number}", recorded_by=user_id, is_demo=payment.is_demo))
        return
    remaining = order.total_cents - order.paid_cents
    if payment.amount_cents > remaining:
        raise BusinessError("payment.exceeds_balance", remaining_cents=remaining)
    fund_part, revenue_part = allocate_payment(payment.amount_cents, order.client_funds_cents,
                                               _funds_paid_for_order(db, order.id))
    payment.fund_part_cents, payment.revenue_part_cents = fund_part, revenue_part
    if fund_part:
        db.add(ClientFundEntry(number=next_number(db, "fund"), client_id=order.client_id, order_id=order.id,
                               payment_id=payment.id, kind="deposit", amount_cents=fund_part, date=today,
                               reference=payment.number, description=f"Fonds marchandises — {order.number}",
                               recorded_by=user_id, is_demo=payment.is_demo))
    if revenue_part:
        quote = db.get(Quote, order.quote_id) if order.quote_id else None
        for category, amount in split_service_revenue(revenue_part, _service_components(quote, order)).items():
            db.add(Revenue(number=next_number(db, "revenue"), date=today, category=category, amount_cents=amount,
                           client_id=order.client_id, order_id=order.id, payment_id=payment.id,
                           description=f"{order.number} — {payment.number}", recorded_by=user_id,
                           is_demo=payment.is_demo))
    order.paid_cents += payment.amount_cents
    if order.paid_cents >= order.total_cents and order.status == "pending_payment":
        order.status = "paid"
    notifications.queue(db, order.client, "payment_received", "payment", payment.id, number=payment.number,
                        amount=notifications.format_htg(payment.amount_cents), order=order.number)


def record_payment(db: Session, *, client: Client, order: Order | None, amount_cents: int, method: str,
                   reference: str | None, user_id: int | None, status: str = "confirmed", notes: str | None = None,
                   is_simulated: bool = False, proof_id: int | None = None) -> Payment:
    if amount_cents <= 0:
        raise BusinessError("payment.invalid_amount")
    if method not in PAYMENT_METHODS:
        raise BusinessError("payment.invalid_method")
    if order is not None:
        if order.client_id != client.id:
            raise BusinessError("payment.client_mismatch")
        if order.status == "cancelled":
            raise BusinessError("order.cancelled")
        if amount_cents > order.total_cents - order.paid_cents:
            raise BusinessError("payment.exceeds_balance", remaining_cents=order.total_cents - order.paid_cents)
    payment = Payment(number=next_number(db, "payment"), client_id=client.id, order_id=order.id if order else None,
                      amount_cents=amount_cents, method=method, reference=reference, status=status, notes=notes,
                      recorded_by=user_id, is_simulated=is_simulated, is_demo=client.is_demo or is_simulated,
                      proof_id=proof_id)
    db.add(payment)
    db.flush()
    if status == "confirmed":
        _apply_confirmed_payment(db, payment, order, user_id)
    audit.record(db, "finance", "payment.record", user_id=user_id, entity="payment", entity_id=payment.id,
                 details={"amount_cents": amount_cents, "method": method, "status": status,
                          "order": order.number if order else None, "simulated": is_simulated})
    return payment


def confirm_payment(db: Session, payment: Payment, *, user_id: int | None) -> Payment:
    if payment.status != "pending":
        raise BusinessError("payment.not_pending")
    order = db.get(Order, payment.order_id) if payment.order_id else None
    payment.status = "confirmed"
    payment.recorded_by = user_id
    _apply_confirmed_payment(db, payment, order, user_id)
    audit.record(db, "finance", "payment.confirm", user_id=user_id, entity="payment", entity_id=payment.id,
                 details={"amount_cents": payment.amount_cents})
    return payment


def reject_payment(db: Session, payment: Payment, *, user_id: int | None, reason: str | None) -> Payment:
    if payment.status != "pending":
        raise BusinessError("payment.not_pending")
    payment.status = "rejected"
    payment.notes = ((payment.notes or "") + f"\n[Rejet] {reason or ''}").strip()
    audit.record(db, "finance", "payment.reject", user_id=user_id, entity="payment", entity_id=payment.id)
    return payment


# --------------------------------------------------------------------------- orders
def mark_purchased(db: Session, order: Order, *, supplier_order_ref: str, purchase_amount_cents: int,
                   supplier_id: int | None, user_id: int | None) -> Order:
    if order.status != "paid":
        raise BusinessError("order.not_fully_paid" if order.status == "pending_payment" else "order.invalid_transition")
    if purchase_amount_cents <= 0:
        raise BusinessError("order.invalid_purchase_amount")
    balance = fund_balance(db, client_id=order.client_id, order_id=order.id)
    if purchase_amount_cents > balance:
        raise BusinessError("funds.insufficient", balance_cents=balance)
    order.status = "purchased"
    order.supplier_order_ref = supplier_order_ref
    order.purchase_amount_cents = purchase_amount_cents
    order.purchased_at = utcnow()
    if supplier_id:
        order.supplier_id = supplier_id
    db.add(ClientFundEntry(number=next_number(db, "fund"), client_id=order.client_id, order_id=order.id,
                           kind="disbursement", amount_cents=-purchase_amount_cents, date=date.today(),
                           reference=supplier_order_ref, description=f"Achat fournisseur — {order.number}",
                           recorded_by=user_id, is_demo=order.is_demo))
    audit.record(db, "finance", "order.purchase", user_id=user_id, entity="order", entity_id=order.id,
                 details={"amount_cents": purchase_amount_cents, "ref": supplier_order_ref})
    notify_order_status(db, order)
    return order


def notify_order_status(db: Session, order: Order) -> None:
    lang = order.client.preferred_language if order.client.preferred_language in ORDER_STATUS_LABELS else "fr"
    notifications.queue(db, order.client, "order_status", "order", order.id, number=order.number,
                        status=ORDER_STATUS_LABELS[lang].get(order.status, order.status))


def set_order_status(db: Session, order: Order, status: str, *, user_id: int | None, notify: bool = True) -> Order:
    if status == order.status:
        return order
    if status == "cancelled":
        if order.status not in ("pending_payment", "paid"):
            raise BusinessError("order.cannot_cancel")
        if order.paid_cents:
            raise BusinessError("order.refund_first")
    elif status not in ORDER_FLOW:
        raise BusinessError("order.invalid_status")
    else:
        cur = ORDER_FLOW.index(order.status) if order.status in ORDER_FLOW else -1
        new = ORDER_FLOW.index(status)
        if new <= cur:
            raise BusinessError("order.invalid_transition")
        if new > ORDER_FLOW.index("paid") and order.paid_cents < order.total_cents:
            raise BusinessError("order.not_fully_paid")
        if status == "purchased":
            raise BusinessError("order.use_purchase_action")
        if cur < ORDER_FLOW.index("purchased") < new:
            raise BusinessError("order.purchase_first")
    old = order.status
    order.status = status
    audit.record(db, "data", "order.status", user_id=user_id, entity="order", entity_id=order.id,
                 details={"from": old, "to": status})
    if notify:
        notify_order_status(db, order)
    return order


# --------------------------------------------------------------------------- client funds
def fund_balance(db: Session, *, client_id: int | None = None, order_id: int | None = None) -> int:
    stmt = select(func.coalesce(func.sum(ClientFundEntry.amount_cents), 0))
    if client_id is not None:
        stmt = stmt.where(ClientFundEntry.client_id == client_id)
    if order_id is not None:
        stmt = stmt.where(ClientFundEntry.order_id == order_id)
    return int(db.execute(stmt).scalar_one())


def fund_movement(db: Session, *, client: Client, kind: str, amount_cents: int, order: Order | None,
                  reference: str | None, description: str | None, user_id: int | None) -> ClientFundEntry:
    """Manual fund movement: refund (−), adjustment (±), disbursement (−), deposit (+)."""
    if kind not in ("deposit", "disbursement", "refund", "adjustment"):
        raise BusinessError("funds.invalid_kind")
    if amount_cents == 0:
        raise BusinessError("funds.invalid_amount")
    signed = abs(amount_cents) if kind == "deposit" else (-abs(amount_cents) if kind in ("disbursement", "refund") else amount_cents)
    if signed < 0:
        balance = fund_balance(db, client_id=client.id, order_id=order.id if order else None)
        if balance + signed < 0:
            raise BusinessError("funds.insufficient", balance_cents=balance)
    entry = ClientFundEntry(number=next_number(db, "fund"), client_id=client.id, order_id=order.id if order else None,
                            kind=kind, amount_cents=signed, date=date.today(), reference=reference,
                            description=description, recorded_by=user_id, is_demo=client.is_demo)
    db.add(entry)
    db.flush()
    audit.record(db, "finance", f"funds.{kind}", user_id=user_id, entity="fund", entity_id=entry.id,
                 details={"amount_cents": signed, "client": client.code})
    return entry
