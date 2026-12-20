"""Business entities: clients, partners, requests, quotes, orders, parcels, deliveries, claims.

All monetary amounts are stored as integer cents of HTG (``*_cents``) unless the
column name says otherwise. Weights are stored in hundredths of a pound (``*_lb_x100``).
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database.base import Base, TimestampMixin, utcnow


class Client(TimestampMixin, Base):
    __tablename__ = "clients"
    code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), unique=True)
    client_type: Mapped[str] = mapped_column(String(20), nullable=False, default="individual")
    full_name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    company_name: Mapped[str | None] = mapped_column(String(160))
    email: Mapped[str | None] = mapped_column(String(190), index=True)
    phone: Mapped[str | None] = mapped_column(String(40), index=True)
    whatsapp: Mapped[str | None] = mapped_column(String(40))
    address: Mapped[str | None] = mapped_column(String(255))
    city: Mapped[str | None] = mapped_column(String(80))
    nif: Mapped[str | None] = mapped_column(String(40))
    preferred_language: Mapped[str] = mapped_column(String(5), default="fr", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    __table_args__ = (
        CheckConstraint("client_type IN ('individual','entrepreneur','institution')", name="client_type"),
    )


class Supplier(TimestampMixin, Base):
    __tablename__ = "suppliers"
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="platform")  # platform|wholesaler|local
    country: Mapped[str | None] = mapped_column(String(60))
    website: Mapped[str | None] = mapped_column(String(255))
    contact_name: Mapped[str | None] = mapped_column(String(160))
    email: Mapped[str | None] = mapped_column(String(190))
    phone: Mapped[str | None] = mapped_column(String(40))
    reliability: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    legal_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)


class Forwarder(TimestampMixin, Base):
    __tablename__ = "forwarders"
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    address: Mapped[str | None] = mapped_column(String(255))
    city: Mapped[str | None] = mapped_column(String(80))
    country: Mapped[str | None] = mapped_column(String(60))
    contact_name: Mapped[str | None] = mapped_column(String(160))
    email: Mapped[str | None] = mapped_column(String(190))
    phone: Mapped[str | None] = mapped_column(String(40))
    cost_per_lb_cents: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    transit_days: Mapped[int | None] = mapped_column(Integer)
    insurance: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)


class ServiceRequest(TimestampMixin, Base):
    __tablename__ = "requests"
    number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="RESTRICT"), index=True, nullable=False)
    channel: Mapped[str] = mapped_column(String(20), nullable=False, default="web")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    product_url: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    estimated_price_cents: Mapped[int | None] = mapped_column(Integer)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    attachment_id: Mapped[int | None] = mapped_column(ForeignKey("uploads.id", ondelete="SET NULL"))
    delivery_mode: Mapped[str] = mapped_column(String(10), default="pickup", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="new", nullable=False, index=True)
    assigned_to: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    notes: Mapped[str | None] = mapped_column(Text)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)

    client: Mapped[Client] = relationship(lazy="joined")
    __table_args__ = (CheckConstraint("quantity > 0", name="qty_positive"),)


class Quote(TimestampMixin, Base):
    __tablename__ = "quotes"
    number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    request_id: Mapped[int | None] = mapped_column(ForeignKey("requests.id", ondelete="SET NULL"), index=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="RESTRICT"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="draft", nullable=False, index=True)
    client_type: Mapped[str] = mapped_column(String(20), nullable=False)
    rate_x10000: Mapped[int] = mapped_column(Integer, nullable=False)
    commission_bp: Mapped[int] = mapped_column(Integer, nullable=False)
    commission_fixed_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    transport_rate_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    merchandise_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    foreign_shipping_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    foreign_tax_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    customs_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    commission_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    transport_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    handling_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    delivery_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    client_funds_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    service_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_weight_lb_x100: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    billed_weight_lb: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    delivery_mode: Mapped[str] = mapped_column(String(10), default="pickup", nullable=False)
    valid_until: Mapped[datetime | None] = mapped_column(DateTime)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime)
    notes: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)

    client: Mapped[Client] = relationship(lazy="joined")
    lines: Mapped[list["QuoteLine"]] = relationship(
        back_populates="quote", cascade="all, delete-orphan", order_by="QuoteLine.id", lazy="selectin"
    )
    __table_args__ = (
        CheckConstraint("total_cents >= 0", name="total_positive"),
        CheckConstraint("discount_cents >= 0", name="discount_positive"),
    )


class QuoteLine(Base):
    __tablename__ = "quote_lines"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    quote_id: Mapped[int] = mapped_column(ForeignKey("quotes.id", ondelete="CASCADE"), index=True, nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    product_url: Mapped[str | None] = mapped_column(Text)
    supplier_id: Mapped[int | None] = mapped_column(ForeignKey("suppliers.id", ondelete="SET NULL"))
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    unit_price_cents: Mapped[int] = mapped_column(Integer, nullable=False)  # in line currency
    unit_weight_lb_x100: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    line_total_htg_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    quote: Mapped[Quote] = relationship(back_populates="lines")
    __table_args__ = (
        CheckConstraint("quantity > 0", name="qty_positive"),
        CheckConstraint("unit_price_cents >= 0", name="price_positive"),
    )


class Order(TimestampMixin, Base):
    __tablename__ = "orders"
    number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    quote_id: Mapped[int | None] = mapped_column(ForeignKey("quotes.id", ondelete="SET NULL"), unique=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="RESTRICT"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending_payment", nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    supplier_id: Mapped[int | None] = mapped_column(ForeignKey("suppliers.id", ondelete="SET NULL"))
    forwarder_id: Mapped[int | None] = mapped_column(ForeignKey("forwarders.id", ondelete="SET NULL"))
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    client_funds_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    service_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    paid_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    supplier_order_ref: Mapped[str | None] = mapped_column(String(120))
    purchase_amount_cents: Mapped[int | None] = mapped_column(Integer)
    purchased_at: Mapped[datetime | None] = mapped_column(DateTime)
    delivery_mode: Mapped[str] = mapped_column(String(10), default="pickup", nullable=False)
    delivery_address: Mapped[str | None] = mapped_column(String(255))
    notes: Mapped[str | None] = mapped_column(Text)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)

    client: Mapped[Client] = relationship(lazy="joined")
    __table_args__ = (
        CheckConstraint("paid_cents >= 0", name="paid_positive"),
        CheckConstraint("total_cents >= 0", name="total_positive"),
    )


class Parcel(TimestampMixin, Base):
    __tablename__ = "parcels"
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"), index=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="RESTRICT"), index=True, nullable=False)
    forwarder_id: Mapped[int | None] = mapped_column(ForeignKey("forwarders.id", ondelete="SET NULL"))
    carrier_tracking: Mapped[str | None] = mapped_column(String(80), index=True)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="expected", nullable=False, index=True)
    declared_weight_lb_x100: Mapped[int | None] = mapped_column(Integer)
    received_weight_lb_x100: Mapped[int | None] = mapped_column(Integer)
    condition: Mapped[str | None] = mapped_column(String(20))
    shelf: Mapped[str | None] = mapped_column(String(40))
    photo_id: Mapped[int | None] = mapped_column(ForeignKey("uploads.id", ondelete="SET NULL"))
    arrived_at: Mapped[datetime | None] = mapped_column(DateTime)
    ready_at: Mapped[datetime | None] = mapped_column(DateTime)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime)
    storage_free_until: Mapped[datetime | None] = mapped_column(DateTime)
    notes: Mapped[str | None] = mapped_column(Text)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)

    client: Mapped[Client] = relationship(lazy="joined")
    events: Mapped[list["TrackingEvent"]] = relationship(
        back_populates="parcel", cascade="all, delete-orphan", order_by="TrackingEvent.id", lazy="selectin"
    )


class TrackingEvent(Base):
    __tablename__ = "tracking_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    parcel_id: Mapped[int] = mapped_column(ForeignKey("parcels.id", ondelete="CASCADE"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    location: Mapped[str | None] = mapped_column(String(120))
    note: Mapped[str | None] = mapped_column(String(255))
    is_public: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    parcel: Mapped[Parcel] = relationship(back_populates="events")


class Delivery(TimestampMixin, Base):
    __tablename__ = "deliveries"
    number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="RESTRICT"), index=True, nullable=False)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"), index=True)
    parcel_id: Mapped[int | None] = mapped_column(ForeignKey("parcels.id", ondelete="SET NULL"), index=True)
    mode: Mapped[str] = mapped_column(String(10), nullable=False, default="pickup")
    address: Mapped[str | None] = mapped_column(String(255))
    courier: Mapped[str | None] = mapped_column(String(120))
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="planned", index=True)
    fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    recipient_name: Mapped[str | None] = mapped_column(String(160))
    recipient_id_doc: Mapped[str | None] = mapped_column(String(80))
    notes: Mapped[str | None] = mapped_column(Text)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)

    client: Mapped[Client] = relationship(lazy="joined")


class Claim(TimestampMixin, Base):
    __tablename__ = "claims"
    number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="RESTRICT"), index=True, nullable=False)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    parcel_id: Mapped[int | None] = mapped_column(ForeignKey("parcels.id", ondelete="SET NULL"))
    category: Mapped[str] = mapped_column(String(20), nullable=False, default="other")
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="open", index=True)
    priority: Mapped[str] = mapped_column(String(10), nullable=False, default="normal")
    resolution: Mapped[str | None] = mapped_column(Text)
    due_response_at: Mapped[datetime | None] = mapped_column(DateTime)
    first_response_at: Mapped[datetime | None] = mapped_column(DateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime)
    assigned_to: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)

    client: Mapped[Client] = relationship(lazy="joined")
    messages: Mapped[list["ClaimMessage"]] = relationship(
        cascade="all, delete-orphan", order_by="ClaimMessage.id", lazy="selectin"
    )


class ClaimMessage(Base):
    __tablename__ = "claim_messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id", ondelete="CASCADE"), index=True, nullable=False)
    author_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    author_name: Mapped[str] = mapped_column(String(160), nullable=False)
    is_staff: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
