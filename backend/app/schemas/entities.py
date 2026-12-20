"""Pydantic request schemas (server-side validation). Money = integer cents (HTG unless stated)."""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Lang = Literal["fr", "ht", "en"]
ClientType = Literal["individual", "entrepreneur", "institution"]
PayMethod = Literal["cash", "moncash", "natcash", "card", "transfer", "cheque"]
Str = lambda n: Field(default=None, max_length=n)  # noqa: E731


class In(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


# ----------------------------------------------------------------- auth / users
class LoginIn(In):
    email: str = Field(max_length=190)
    password: str = Field(max_length=256)


class RegisterIn(In):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str = Field(min_length=6, max_length=40)
    whatsapp: str | None = Str(40)
    password: str = Field(max_length=256)
    client_type: ClientType = "individual"
    company_name: str | None = Str(160)
    address: str | None = Str(255)
    city: str | None = Str(80)
    language: Lang = "fr"


class PasswordChangeIn(In):
    current_password: str = Field(max_length=256)
    new_password: str = Field(max_length=256)


class UserCreateIn(In):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = Str(40)
    role_id: int
    password: str = Field(max_length=256)
    language: Lang = "fr"


class UserUpdateIn(In):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Str(40)
    role_id: int | None = None
    is_active: bool | None = None
    language: Lang | None = None
    password: str | None = Field(default=None, max_length=256)


class RoleUpdateIn(In):
    name: str | None = Field(default=None, max_length=120)
    permissions: list[str]


class ProfileIn(In):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Str(40)
    whatsapp: str | None = Str(40)
    address: str | None = Str(255)
    city: str | None = Str(80)
    company_name: str | None = Str(160)
    language: Lang | None = None


# ----------------------------------------------------------------- setup
class SetupAdminIn(In):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str | None = Str(40)
    password: str = Field(max_length=256)


class CompanyIn(In):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    legal_name: str | None = Str(200)
    tagline: str | None = Str(200)
    address: str | None = Str(255)
    city: str | None = Str(120)
    phone: str | None = Str(40)
    whatsapp: str | None = Str(40)
    email: str | None = Str(190)
    website: str | None = Str(200)
    nif: str | None = Str(40)
    patente: str | None = Str(40)
    currency: Literal["HTG"] | None = None
    default_language: Lang | None = None
    opening_hours: str | None = Str(200)
    legal_notes: str | None = Str(4000)


class TierIn(In):
    bp: int = Field(ge=0, le=10_000)
    fixed_cents: int = Field(ge=0, le=100_000_000)


class PricingIn(In):
    individual: TierIn | None = None
    entrepreneur: TierIn | None = None
    institution: TierIn | None = None
    transport_per_lb_cents: int | None = Field(default=None, ge=0, le=10_000_000)
    handling_cents: int | None = Field(default=None, ge=0, le=10_000_000)
    home_delivery_cents: int | None = Field(default=None, ge=0, le=10_000_000)
    free_storage_days: int | None = Field(default=None, ge=0, le=365)
    storage_fee_per_day_cents: int | None = Field(default=None, ge=0, le=10_000_000)
    quote_validity_hours: int | None = Field(default=None, ge=1, le=24 * 60)
    quote_response_hours: int | None = Field(default=None, ge=1, le=24 * 60)
    claim_registration_hours: int | None = Field(default=None, ge=1, le=24 * 60)
    claim_response_hours: int | None = Field(default=None, ge=1, le=24 * 60)
    reservation_hours: int | None = Field(default=None, ge=1, le=24 * 60)


class IntegrationsIn(In):
    mode: Literal["local", "demo", "connected"] | None = None
    exchange_rate_url: str | None = Str(500)
    exchange_rate_json_path: str | None = Str(200)
    whatsapp_enabled: bool | None = None

    @field_validator("exchange_rate_url")
    @classmethod
    def _https(cls, v: str | None) -> str | None:
        if v and not v.startswith("https://"):
            raise ValueError("https required")
        return v


class BackupSettingsIn(In):
    auto: bool | None = None
    retention: int | None = Field(default=None, ge=1, le=365)


class SetupIn(In):
    company: CompanyIn
    pricing: PricingIn | None = None
    admin: SetupAdminIn
    rate_x10000: int | None = Field(default=None, ge=100_000, le=10_000_000)
    load_demo: bool = False


class RateIn(In):
    rate_x10000: int = Field(ge=100_000, le=10_000_000)


# ----------------------------------------------------------------- partners & clients
class ClientIn(In):
    full_name: str = Field(min_length=2, max_length=160)
    client_type: ClientType = "individual"
    company_name: str | None = Str(160)
    email: EmailStr | None = None
    phone: str | None = Str(40)
    whatsapp: str | None = Str(40)
    address: str | None = Str(255)
    city: str | None = Str(80)
    nif: str | None = Str(40)
    preferred_language: Lang = "fr"
    notes: str | None = Str(4000)
    is_active: bool = True


class SupplierIn(In):
    name: str = Field(min_length=2, max_length=160)
    kind: Literal["platform", "wholesaler", "local"] = "platform"
    country: str | None = Str(60)
    website: str | None = Str(255)
    contact_name: str | None = Str(160)
    email: EmailStr | None = None
    phone: str | None = Str(40)
    reliability: int = Field(default=3, ge=1, le=5)
    legal_verified: bool = False
    notes: str | None = Str(4000)
    is_active: bool = True


class ForwarderIn(In):
    name: str = Field(min_length=2, max_length=160)
    address: str | None = Str(255)
    city: str | None = Str(80)
    country: str | None = Str(60)
    contact_name: str | None = Str(160)
    email: EmailStr | None = None
    phone: str | None = Str(40)
    cost_per_lb_cents: int = Field(default=0, ge=0, le=10_000_000)
    transit_days: int | None = Field(default=None, ge=0, le=365)
    insurance: bool = False
    notes: str | None = Str(4000)
    is_active: bool = True


class ProductIn(In):
    sku: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=2, max_length=160)
    description: str | None = Str(4000)
    category: Literal["women", "men", "children", "accessories", "other"] = "women"
    size: str | None = Str(20)
    color: str | None = Str(40)
    price_cents: int = Field(ge=0, le=1_000_000_000)
    cost_cents: int = Field(default=0, ge=0, le=1_000_000_000)
    low_stock_threshold: int = Field(default=2, ge=0, le=100_000)
    image_id: int | None = None
    is_published: bool = True
    is_active: bool = True


class ExpenseIn(In):
    date: date
    category: Literal["rent", "salaries", "utilities", "transport", "advertising", "purchases", "stock",
                      "equipment", "fees", "loan", "other"]
    amount_cents: int = Field(gt=0, le=10_000_000_000)
    supplier_id: int | None = None
    payee: str | None = Str(160)
    method: PayMethod = "cash"
    reference: str | None = Str(120)
    receipt_id: int | None = None
    description: str = Field(min_length=2, max_length=255)


class RevenueIn(In):
    date: date
    category: Literal["commission", "transport", "handling", "delivery", "direct_sale", "storage", "other"]
    amount_cents: int = Field(gt=0, le=10_000_000_000)
    client_id: int | None = None
    description: str = Field(min_length=2, max_length=255)


class ContactStatusIn(In):
    status: Literal["new", "read", "answered", "archived"]


# ----------------------------------------------------------------- requests / quotes
class RequestIn(In):
    client_id: int
    channel: Literal["web", "whatsapp", "phone", "store", "email"] = "store"
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Str(4000)
    product_url: str | None = Str(2000)
    quantity: int = Field(default=1, ge=1, le=100_000)
    estimated_price_cents: int | None = Field(default=None, ge=0)
    currency: Literal["USD", "HTG"] = "USD"
    attachment_id: int | None = None
    delivery_mode: Literal["pickup", "home"] = "pickup"
    notes: str | None = Str(4000)


class RequestUpdateIn(In):
    status: Literal["new", "in_review", "quoted", "accepted", "rejected", "closed"] | None = None
    assigned_to: int | None = None
    notes: str | None = Str(4000)


class PublicRequestIn(In):
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr | None = None
    phone: str = Field(min_length=6, max_length=40)
    client_type: ClientType = "individual"
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Str(4000)
    product_url: str | None = Str(2000)
    quantity: int = Field(default=1, ge=1, le=100_000)
    estimated_price_cents: int | None = Field(default=None, ge=0)
    delivery_mode: Literal["pickup", "home"] = "pickup"
    language: Lang = "fr"
    attachment_id: int | None = None


class ClientRequestIn(In):
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Str(4000)
    product_url: str | None = Str(2000)
    quantity: int = Field(default=1, ge=1, le=100_000)
    estimated_price_cents: int | None = Field(default=None, ge=0)
    delivery_mode: Literal["pickup", "home"] = "pickup"
    attachment_id: int | None = None


class QuoteLineIn(In):
    description: str = Field(min_length=1, max_length=255)
    product_url: str | None = Str(2000)
    supplier_id: int | None = None
    quantity: int = Field(ge=1, le=100_000)
    currency: Literal["USD", "HTG"] = "USD"
    unit_price_cents: int = Field(ge=0, le=10_000_000_000)
    unit_weight_lb_x100: int = Field(default=0, ge=0, le=10_000_000)


class QuoteIn(In):
    client_id: int
    request_id: int | None = None
    lines: list[QuoteLineIn] = Field(min_length=1, max_length=100)
    foreign_shipping_cents: int = Field(default=0, ge=0)
    foreign_tax_cents: int = Field(default=0, ge=0)
    customs_cents: int = Field(default=0, ge=0)
    handling_cents: int | None = Field(default=None, ge=0)
    discount_cents: int = Field(default=0, ge=0)
    delivery_mode: Literal["pickup", "home"] = "pickup"
    rate_x10000: int | None = Field(default=None, ge=100_000, le=10_000_000)
    notes: str | None = Str(4000)


class EstimateIn(In):
    client_type: ClientType = "individual"
    price_usd_cents: int = Field(ge=0, le=10_000_000_000)
    quantity: int = Field(default=1, ge=1, le=10_000)
    weight_lb_x100: int = Field(default=0, ge=0, le=10_000_000)
    delivery_mode: Literal["pickup", "home"] = "pickup"


class ReasonIn(In):
    reason: str | None = Str(1000)


# ----------------------------------------------------------------- orders / payments / funds
class OrderUpdateIn(In):
    supplier_id: int | None = None
    forwarder_id: int | None = None
    delivery_mode: Literal["pickup", "home"] | None = None
    delivery_address: str | None = Str(255)
    notes: str | None = Str(4000)


class OrderStatusIn(In):
    status: Literal["shipped", "in_transit", "arrived", "ready", "delivered", "closed", "cancelled"]


class PurchaseIn(In):
    supplier_order_ref: str = Field(min_length=2, max_length=120)
    purchase_amount_cents: int = Field(gt=0)
    supplier_id: int | None = None


class PaymentIn(In):
    client_id: int
    order_id: int | None = None
    amount_cents: int = Field(gt=0, le=10_000_000_000)
    method: PayMethod
    reference: str | None = Str(120)
    notes: str | None = Str(2000)
    simulated: bool = False
    proof_id: int | None = None


class ClientPaymentIn(In):
    order_id: int
    amount_cents: int = Field(gt=0, le=10_000_000_000)
    method: Literal["moncash", "natcash", "transfer", "cheque", "card"]
    reference: str = Field(min_length=3, max_length=120)
    proof_id: int | None = None
    notes: str | None = Str(2000)


class FundMovementIn(In):
    client_id: int
    order_id: int | None = None
    kind: Literal["deposit", "disbursement", "refund", "adjustment"]
    amount_cents: int
    reference: str | None = Str(120)
    description: str = Field(min_length=2, max_length=255)


# ----------------------------------------------------------------- logistics
class ParcelIn(In):
    client_id: int
    order_id: int | None = None
    forwarder_id: int | None = None
    carrier_tracking: str | None = Str(80)
    description: str = Field(min_length=2, max_length=255)
    declared_weight_lb_x100: int | None = Field(default=None, ge=0)
    notes: str | None = Str(4000)


class ParcelUpdateIn(In):
    forwarder_id: int | None = None
    carrier_tracking: str | None = Str(80)
    description: str | None = Field(default=None, min_length=2, max_length=255)
    declared_weight_lb_x100: int | None = Field(default=None, ge=0)
    shelf: str | None = Str(40)
    notes: str | None = Str(4000)


class ParcelStatusIn(In):
    status: Literal["at_forwarder", "in_transit", "customs", "ready", "delivered"]
    location: str | None = Str(120)
    note: str | None = Str(255)
    is_public: bool = True


class ParcelReceiveIn(In):
    received_weight_lb_x100: int | None = Field(default=None, ge=0)
    condition: Literal["ok", "damaged", "incomplete"]
    shelf: str | None = Str(40)
    photo_id: int | None = None
    note: str | None = Str(255)


class DeliveryIn(In):
    client_id: int
    parcel_id: int | None = None
    order_id: int | None = None
    mode: Literal["pickup", "home"]
    address: str | None = Str(255)
    courier: str | None = Str(120)
    scheduled_at: datetime | None = None
    fee_cents: int = Field(default=0, ge=0)
    notes: str | None = Str(4000)


class DeliveryUpdateIn(In):
    status: Literal["planned", "out", "failed", "cancelled"] | None = None
    courier: str | None = Str(120)
    scheduled_at: datetime | None = None
    address: str | None = Str(255)
    notes: str | None = Str(4000)


class DeliveryCompleteIn(In):
    recipient_name: str = Field(min_length=2, max_length=160)
    recipient_id_doc: str | None = Str(80)
    collect_fee: bool = False


class ClaimIn(In):
    client_id: int
    order_id: int | None = None
    parcel_id: int | None = None
    category: Literal["damaged", "missing", "delay", "billing", "service", "other"] = "other"
    subject: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=3, max_length=4000)


class ClientClaimIn(In):
    order_id: int | None = None
    parcel_id: int | None = None
    category: Literal["damaged", "missing", "delay", "billing", "service", "other"] = "other"
    subject: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=3, max_length=4000)


class MessageIn(In):
    body: str = Field(min_length=1, max_length=4000)


class ClaimStatusIn(In):
    status: Literal["open", "in_progress", "resolved", "rejected"]
    resolution: str | None = Str(4000)
    assigned_to: int | None = None


# ----------------------------------------------------------------- stock
class StockAdjustIn(In):
    kind: Literal["in", "out", "adjust"]
    quantity: int = Field(ge=0, le=1_000_000)
    reason: str | None = Str(255)


class SaleItemIn(In):
    product_id: int
    quantity: int = Field(ge=1, le=10_000)
    unit_price_cents: int | None = Field(default=None, ge=0)


class SaleIn(In):
    items: list[SaleItemIn] = Field(min_length=1, max_length=100)
    client_id: int | None = None
    customer_name: str | None = Str(160)
    payment_method: PayMethod = "cash"
    payment_reference: str | None = Str(80)


class ReservationIn(In):
    product_id: int
    quantity: int = Field(default=1, ge=1, le=100)
    contact_name: str = Field(min_length=2, max_length=160)
    contact_phone: str = Field(min_length=6, max_length=40)
    client_id: int | None = None
    notes: str | None = Str(1000)


class ReservationStatusIn(In):
    status: Literal["confirmed", "collected", "cancelled"]
    payment_method: PayMethod = "cash"


class ContactIn(In):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr | None = None
    phone: str | None = Str(40)
    subject: str = Field(min_length=2, max_length=200)
    message: str = Field(min_length=5, max_length=4000)


class RestoreIn(In):
    name: str = Field(max_length=200)
    confirmation: str = Field(max_length=40)
