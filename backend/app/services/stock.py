"""Stock, reservations and direct sales (espace commercial de Delmas)."""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.base import utcnow
from ..models import Client, Product, Reservation, Revenue, Sale, SaleLine, StockMovement
from . import audit, settings_service
from .errors import BusinessError
from .numbering import next_number
from .orders import PAYMENT_METHODS


def available(p: Product) -> int:
    return p.quantity - p.reserved_qty


def _move(db: Session, p: Product, kind: str, qty: int, reason: str | None, reference: str | None,
          user_id: int | None) -> None:
    db.add(StockMovement(product_id=p.id, kind=kind, quantity=qty, balance_after=p.quantity, reason=reason,
                         reference=reference, user_id=user_id, is_demo=p.is_demo))


def adjust_stock(db: Session, p: Product, *, kind: str, quantity: int, reason: str | None,
                 user_id: int | None) -> Product:
    """kind: in (+), out (−), adjust (set absolute quantity)."""
    if kind == "in":
        if quantity <= 0:
            raise BusinessError("stock.invalid_quantity")
        p.quantity += quantity
        delta = quantity
    elif kind == "out":
        if quantity <= 0 or quantity > available(p):
            raise BusinessError("stock.insufficient")
        p.quantity -= quantity
        delta = -quantity
    elif kind == "adjust":
        if quantity < p.reserved_qty:
            raise BusinessError("stock.below_reserved")
        delta = quantity - p.quantity
        p.quantity = quantity
    else:
        raise BusinessError("stock.invalid_kind")
    _move(db, p, kind, delta, reason, None, user_id)
    audit.record(db, "data", f"stock.{kind}", user_id=user_id, entity="product", entity_id=p.id,
                 details={"delta": delta, "balance": p.quantity})
    return p


# --------------------------------------------------------------------------- reservations
def expire_reservations(db: Session) -> int:
    now = utcnow()
    rows = db.execute(select(Reservation).where(Reservation.status.in_(("pending", "confirmed")),
                                                Reservation.expires_at < now)).scalars().all()
    for r in rows:
        _release(db, r, "expired", None)
    return len(rows)


def create_reservation(db: Session, *, product: Product, quantity: int, contact_name: str, contact_phone: str,
                       client: Client | None, notes: str | None, user_id: int | None) -> Reservation:
    expire_reservations(db)
    if not product.is_active or quantity <= 0:
        raise BusinessError("reservation.invalid")
    if available(product) < quantity:
        raise BusinessError("stock.insufficient")
    hours = int(settings_service.get(db, "pricing")["reservation_hours"])
    r = Reservation(number=next_number(db, "reservation"), product_id=product.id, quantity=quantity,
                    contact_name=contact_name, contact_phone=contact_phone, client_id=client.id if client else None,
                    notes=notes, status="pending", expires_at=utcnow() + timedelta(hours=hours),
                    is_demo=product.is_demo)
    product.reserved_qty += quantity
    db.add(r)
    db.flush()
    _move(db, product, "reserve", 0, f"Réservation {r.number}", r.number, user_id)
    audit.record(db, "data", "reservation.create", user_id=user_id, entity="reservation", entity_id=r.id)
    return r


def _release(db: Session, r: Reservation, status: str, user_id: int | None) -> None:
    p = db.get(Product, r.product_id)
    p.reserved_qty = max(0, p.reserved_qty - r.quantity)
    r.status = status
    _move(db, p, "release", 0, f"Réservation {r.number} — {status}", r.number, user_id)


def set_reservation_status(db: Session, r: Reservation, status: str, *, user_id: int | None,
                           payment_method: str = "cash") -> Reservation:
    if r.status not in ("pending", "confirmed"):
        raise BusinessError("reservation.closed")
    if status == "confirmed":
        r.status = "confirmed"
    elif status in ("cancelled", "expired"):
        _release(db, r, status, user_id)
    elif status == "collected":
        p = db.get(Product, r.product_id)
        p.reserved_qty -= r.quantity
        r.status = "collected"
        create_sale(db, items=[{"product_id": p.id, "quantity": r.quantity}], client_id=r.client_id,
                    customer_name=r.contact_name, payment_method=payment_method, payment_reference=None,
                    user_id=user_id, reservation=r)
    else:
        raise BusinessError("reservation.invalid_status")
    audit.record(db, "data", "reservation.status", user_id=user_id, entity="reservation", entity_id=r.id,
                 details={"status": status})
    return r


# --------------------------------------------------------------------------- sales
def create_sale(db: Session, *, items: list[dict], client_id: int | None, customer_name: str | None,
                payment_method: str, payment_reference: str | None, user_id: int | None,
                reservation: Reservation | None = None) -> Sale:
    if not items:
        raise BusinessError("sale.empty")
    if payment_method not in PAYMENT_METHODS:
        raise BusinessError("payment.invalid_method")
    sale = Sale(number=next_number(db, "sale"), client_id=client_id, customer_name=customer_name, total_cents=0,
                payment_method=payment_method, payment_reference=payment_reference, created_by=user_id,
                reservation_id=reservation.id if reservation else None)
    total = 0
    is_demo = False
    for item in items:
        p = db.get(Product, int(item["product_id"]))
        qty = int(item["quantity"])
        if p is None or not p.is_active:
            raise BusinessError("product.not_found", status=404)
        if qty <= 0 or qty > available(p):
            raise BusinessError("stock.insufficient", product=p.name)
        price = int(item.get("unit_price_cents") or p.price_cents)
        p.quantity -= qty
        sale.lines.append(SaleLine(product_id=p.id, description=f"{p.name} {p.size or ''}".strip(), quantity=qty,
                                   unit_price_cents=price))
        total += qty * price
        is_demo = is_demo or p.is_demo
        _move(db, p, "sale", -qty, "Vente directe", sale.number, user_id)
    sale.total_cents = total
    sale.is_demo = is_demo
    db.add(sale)
    db.flush()
    db.add(Revenue(number=next_number(db, "revenue"), date=date.today(), category="direct_sale", amount_cents=total,
                   client_id=client_id, sale_id=sale.id, description=f"Vente {sale.number}", recorded_by=user_id,
                   is_demo=is_demo))
    audit.record(db, "finance", "sale.create", user_id=user_id, entity="sale", entity_id=sale.id,
                 details={"total_cents": total, "method": payment_method})
    return sale
