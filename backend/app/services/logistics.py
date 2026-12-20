"""Parcels, tracking events, deliveries and claims."""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database.base import utcnow
from ..models import Claim, ClaimMessage, Client, Delivery, Order, Parcel, Revenue, TrackingEvent
from . import audit, notifications, settings_service
from .errors import BusinessError
from .numbering import next_number
from .orders import ORDER_FLOW, set_order_status

PARCEL_FLOW = ["expected", "at_forwarder", "in_transit", "customs", "arrived", "ready", "delivered"]
# parcel status -> order status reached when all parcels of the order reach it
PARCEL_TO_ORDER = {"at_forwarder": "shipped", "in_transit": "in_transit", "customs": "in_transit",
                   "arrived": "arrived", "ready": "ready", "delivered": "delivered"}


def create_parcel(db: Session, *, client: Client, description: str, order: Order | None = None,
                  forwarder_id: int | None = None, carrier_tracking: str | None = None,
                  declared_weight_lb_x100: int | None = None, notes: str | None = None,
                  user_id: int | None = None) -> Parcel:
    if order is not None and order.client_id != client.id:
        raise BusinessError("parcel.client_mismatch")
    parcel = Parcel(code=next_number(db, "parcel"), client_id=client.id, order_id=order.id if order else None,
                    forwarder_id=forwarder_id or (order.forwarder_id if order else None),
                    carrier_tracking=carrier_tracking, description=description,
                    declared_weight_lb_x100=declared_weight_lb_x100, notes=notes, status="expected",
                    is_demo=client.is_demo)
    parcel.events.append(TrackingEvent(status="expected", note="Colis enregistré", created_by=user_id))
    db.add(parcel)
    db.flush()
    audit.record(db, "data", "parcel.create", user_id=user_id, entity="parcel", entity_id=parcel.id)
    return parcel


def _sync_order(db: Session, parcel: Parcel, user_id: int | None) -> None:
    if not parcel.order_id:
        return
    order = db.get(Order, parcel.order_id)
    if order is None or order.status in ("cancelled", "closed"):
        return
    parcels = db.execute(select(Parcel).where(Parcel.order_id == order.id)).scalars().all()
    min_idx = min(PARCEL_FLOW.index(p.status) for p in parcels)
    target = PARCEL_TO_ORDER.get(PARCEL_FLOW[min_idx])
    if target is None or order.status not in ORDER_FLOW:
        return
    if ORDER_FLOW.index(target) > ORDER_FLOW.index(order.status) and ORDER_FLOW.index(order.status) >= ORDER_FLOW.index("purchased"):
        set_order_status(db, order, target, user_id=user_id, notify=target not in ("ready",))


def update_parcel_status(db: Session, parcel: Parcel, status: str, *, location: str | None = None,
                         note: str | None = None, user_id: int | None = None, is_public: bool = True) -> Parcel:
    if status not in PARCEL_FLOW:
        raise BusinessError("parcel.invalid_status")
    if PARCEL_FLOW.index(status) <= PARCEL_FLOW.index(parcel.status):
        raise BusinessError("parcel.invalid_transition")
    if status == "ready" and parcel.status != "arrived":
        raise BusinessError("parcel.receive_first")
    if status == "arrived":
        raise BusinessError("parcel.use_receive_action")
    if status == "delivered" and parcel.status != "ready":
        raise BusinessError("parcel.not_ready")
    now = utcnow()
    parcel.status = status
    if status == "ready":
        days = int(settings_service.get(db, "pricing")["free_storage_days"])
        parcel.ready_at = now
        parcel.storage_free_until = now + timedelta(days=days)
        notifications.queue(db, parcel.client, "parcel_ready", "parcel", parcel.id, code=parcel.code,
                            until=parcel.storage_free_until.strftime("%d/%m/%Y"))
    if status == "delivered":
        parcel.delivered_at = now
    parcel.events.append(TrackingEvent(status=status, location=location, note=note, created_by=user_id,
                                       is_public=is_public))
    db.flush()
    _sync_order(db, parcel, user_id)
    audit.record(db, "data", "parcel.status", user_id=user_id, entity="parcel", entity_id=parcel.id,
                 details={"status": status})
    return parcel


def receive_parcel(db: Session, parcel: Parcel, *, received_weight_lb_x100: int | None, condition: str,
                   shelf: str | None, photo_id: int | None, note: str | None, user_id: int | None) -> Parcel:
    """Réception en Haïti : contrôle, pesée, photo, étiquette, rangement (plan §5.1-6)."""
    if parcel.status in ("arrived", "ready", "delivered"):
        raise BusinessError("parcel.already_received")
    if condition not in ("ok", "damaged", "incomplete"):
        raise BusinessError("parcel.invalid_condition")
    parcel.status = "arrived"
    parcel.arrived_at = utcnow()
    parcel.received_weight_lb_x100 = received_weight_lb_x100
    parcel.condition = condition
    parcel.shelf = shelf
    if photo_id:
        parcel.photo_id = photo_id
    parcel.events.append(TrackingEvent(status="arrived", location="MATUVU Delmas", note=note or f"Contrôle : {condition}",
                                       created_by=user_id))
    db.flush()
    _sync_order(db, parcel, user_id)
    audit.record(db, "data", "parcel.receive", user_id=user_id, entity="parcel", entity_id=parcel.id,
                 details={"condition": condition, "weight": received_weight_lb_x100})
    return parcel


def storage_status(db: Session, parcel: Parcel) -> dict:
    pricing = settings_service.get(db, "pricing")
    if parcel.status != "ready" or not parcel.storage_free_until:
        return {"overdue_days": 0, "fee_cents": 0}
    overdue = max(0, (utcnow() - parcel.storage_free_until).days)
    return {"overdue_days": overdue, "fee_cents": overdue * int(pricing["storage_fee_per_day_cents"])}


# --------------------------------------------------------------------------- deliveries
def create_delivery(db: Session, *, client: Client, mode: str, parcel: Parcel | None = None, order: Order | None = None,
                    address: str | None = None, courier: str | None = None, scheduled_at=None, fee_cents: int = 0,
                    notes: str | None = None, user_id: int | None = None) -> Delivery:
    if mode not in ("pickup", "home"):
        raise BusinessError("delivery.invalid_mode")
    if mode == "home" and not (address or client.address):
        raise BusinessError("delivery.address_required")
    d = Delivery(number=next_number(db, "delivery"), client_id=client.id, parcel_id=parcel.id if parcel else None,
                 order_id=order.id if order else (parcel.order_id if parcel else None), mode=mode,
                 address=address or (client.address if mode == "home" else None), courier=courier,
                 scheduled_at=scheduled_at, fee_cents=fee_cents, notes=notes, is_demo=client.is_demo)
    db.add(d)
    db.flush()
    audit.record(db, "data", "delivery.create", user_id=user_id, entity="delivery", entity_id=d.id)
    return d


def complete_delivery(db: Session, d: Delivery, *, recipient_name: str, recipient_id_doc: str | None,
                      collect_fee: bool, user_id: int | None) -> Delivery:
    if d.status in ("delivered", "cancelled"):
        raise BusinessError("delivery.closed")
    if not recipient_name.strip():
        raise BusinessError("delivery.recipient_required")
    if d.parcel_id:
        parcel = db.get(Parcel, d.parcel_id)
        if parcel and parcel.status != "ready":
            raise BusinessError("parcel.not_ready")
    d.status = "delivered"
    d.delivered_at = utcnow()
    d.recipient_name = recipient_name
    d.recipient_id_doc = recipient_id_doc
    if d.parcel_id:
        parcel = db.get(Parcel, d.parcel_id)
        update_parcel_status(db, parcel, "delivered", location="MATUVU" if d.mode == "pickup" else d.address,
                             note=f"Remis à {recipient_name}", user_id=user_id)
    if collect_fee and d.fee_cents > 0:
        db.add(Revenue(number=next_number(db, "revenue"), date=date.today(), category="delivery",
                       amount_cents=d.fee_cents, client_id=d.client_id, order_id=d.order_id,
                       description=f"Livraison {d.number}", recorded_by=user_id, is_demo=d.is_demo))
    audit.record(db, "data", "delivery.complete", user_id=user_id, entity="delivery", entity_id=d.id)
    return d


# --------------------------------------------------------------------------- claims
def create_claim(db: Session, *, client: Client, subject: str, description: str, category: str = "other",
                 order_id: int | None = None, parcel_id: int | None = None, author_name: str,
                 user_id: int | None = None, is_staff: bool = False) -> Claim:
    if category not in ("damaged", "missing", "delay", "billing", "service", "other"):
        raise BusinessError("claim.invalid_category")
    hours = int(settings_service.get(db, "pricing")["claim_response_hours"])
    now = utcnow()
    claim = Claim(number=next_number(db, "claim"), client_id=client.id, subject=subject, description=description,
                  category=category, order_id=order_id, parcel_id=parcel_id, status="open",
                  priority="high" if category in ("damaged", "missing") else "normal",
                  due_response_at=now + timedelta(hours=hours), is_demo=client.is_demo)
    claim.messages.append(ClaimMessage(author_user_id=user_id, author_name=author_name, is_staff=is_staff,
                                       body=description))
    db.add(claim)
    db.flush()
    audit.record(db, "data", "claim.create", user_id=user_id, entity="claim", entity_id=claim.id)
    return claim


def add_claim_message(db: Session, claim: Claim, *, body: str, author_name: str, user_id: int | None,
                      is_staff: bool) -> Claim:
    if claim.status in ("resolved", "rejected") and not is_staff:
        raise BusinessError("claim.closed")
    claim.messages.append(ClaimMessage(author_user_id=user_id, author_name=author_name, is_staff=is_staff, body=body))
    if is_staff and claim.first_response_at is None:
        claim.first_response_at = utcnow()
        if claim.status == "open":
            claim.status = "in_progress"
    db.flush()
    return claim


def set_claim_status(db: Session, claim: Claim, status: str, *, resolution: str | None, user_id: int | None) -> Claim:
    if status not in ("open", "in_progress", "resolved", "rejected"):
        raise BusinessError("claim.invalid_status")
    if status in ("resolved", "rejected") and not (resolution or claim.resolution):
        raise BusinessError("claim.resolution_required")
    claim.status = status
    if resolution:
        claim.resolution = resolution
    if status in ("resolved", "rejected"):
        claim.resolved_at = utcnow()
        if claim.first_response_at is None:
            claim.first_response_at = claim.resolved_at
    notifications.queue(db, claim.client, "claim_update", "claim", claim.id, number=claim.number, status=status)
    audit.record(db, "data", "claim.status", user_id=user_id, entity="claim", entity_id=claim.id,
                 details={"status": status})
    return claim
