"""Quote pricing engine — pure functions on integers (no floating point).

Money: integer cents. Rates: HTG per currency unit × 10 000. Weights: lb × 100.

Breakdown of a quote (business plan §2.2, §4.2):

  merchandise      = Σ qty × unit price, converted to HTG          (fonds client)
  foreign shipping = vendor shipping, converted                    (fonds client)
  foreign tax      = vendor sales tax, converted                   (fonds client)
  customs          = droits de douane (saisis)                     (fonds client)
  commission       = round(base × bp / 10 000) + fixed             (CA MATUVU)
                     base = merchandise + foreign shipping + foreign tax
  transport        = ceil(total weight in lb) × rate per lb        (CA MATUVU)
  handling         = frais de manutention (paramétrable)           (CA MATUVU)
  delivery         = livraison à domicile (0 pour un retrait)      (CA MATUVU)
  discount         = remise (réduit d'abord la commission)         (CA MATUVU)
"""
from __future__ import annotations

from dataclasses import dataclass, field


def convert_to_htg(amount_cents: int, rate_x10000: int) -> int:
    """Convert cents of a foreign currency to HTG cents, rounding half up."""
    return (amount_cents * rate_x10000 + 5_000) // 10_000


def percent_of(amount_cents: int, bp: int) -> int:
    """Basis points of an amount, rounded half up (bp = 1/100 of a percent)."""
    return (amount_cents * bp + 5_000) // 10_000


def billed_pounds(weight_lb_x100: int) -> int:
    """Billed weight: total weight rounded up to the next whole pound (minimum 1 if > 0)."""
    if weight_lb_x100 <= 0:
        return 0
    return -(-weight_lb_x100 // 100)


@dataclass
class LineInput:
    description: str
    quantity: int
    unit_price_cents: int
    currency: str = "USD"
    unit_weight_lb_x100: int = 0


@dataclass
class QuoteInput:
    client_type: str
    lines: list[LineInput]
    rate_x10000: int
    commission_bp: int
    commission_fixed_cents: int
    transport_rate_cents: int
    foreign_shipping_cents: int = 0  # in USD cents
    foreign_tax_cents: int = 0  # in USD cents
    customs_cents: int = 0  # HTG
    handling_cents: int = 0  # HTG
    delivery_cents: int = 0  # HTG
    discount_cents: int = 0  # HTG


@dataclass
class QuoteResult:
    line_totals_htg: list[int] = field(default_factory=list)
    merchandise_cents: int = 0
    foreign_shipping_cents: int = 0
    foreign_tax_cents: int = 0
    customs_cents: int = 0
    commission_cents: int = 0
    total_weight_lb_x100: int = 0
    billed_weight_lb: int = 0
    transport_cents: int = 0
    handling_cents: int = 0
    delivery_cents: int = 0
    discount_cents: int = 0
    client_funds_cents: int = 0
    service_cents: int = 0
    total_cents: int = 0


class PricingError(ValueError):
    pass


def compute_quote(q: QuoteInput) -> QuoteResult:
    if q.rate_x10000 <= 0:
        raise PricingError("pricing.invalid_rate")
    if not q.lines:
        raise PricingError("pricing.no_lines")
    for v in (q.foreign_shipping_cents, q.foreign_tax_cents, q.customs_cents, q.handling_cents,
              q.delivery_cents, q.discount_cents, q.commission_bp, q.commission_fixed_cents, q.transport_rate_cents):
        if v < 0:
            raise PricingError("pricing.negative_value")

    r = QuoteResult()
    weight = 0
    for line in q.lines:
        if line.quantity <= 0 or line.unit_price_cents < 0 or line.unit_weight_lb_x100 < 0:
            raise PricingError("pricing.invalid_line")
        rate = 10_000 if line.currency == "HTG" else q.rate_x10000
        total = convert_to_htg(line.quantity * line.unit_price_cents, rate)
        r.line_totals_htg.append(total)
        weight += line.quantity * line.unit_weight_lb_x100

    r.merchandise_cents = sum(r.line_totals_htg)
    r.foreign_shipping_cents = convert_to_htg(q.foreign_shipping_cents, q.rate_x10000)
    r.foreign_tax_cents = convert_to_htg(q.foreign_tax_cents, q.rate_x10000)
    r.customs_cents = q.customs_cents

    base = r.merchandise_cents + r.foreign_shipping_cents + r.foreign_tax_cents
    r.commission_cents = percent_of(base, q.commission_bp) + q.commission_fixed_cents

    r.total_weight_lb_x100 = weight
    r.billed_weight_lb = billed_pounds(weight)
    r.transport_cents = r.billed_weight_lb * q.transport_rate_cents
    r.handling_cents = q.handling_cents
    r.delivery_cents = q.delivery_cents

    service_gross = r.commission_cents + r.transport_cents + r.handling_cents + r.delivery_cents
    if q.discount_cents > service_gross:
        raise PricingError("pricing.discount_too_high")
    r.discount_cents = q.discount_cents

    r.client_funds_cents = base + r.customs_cents
    r.service_cents = service_gross - r.discount_cents
    r.total_cents = r.client_funds_cents + r.service_cents
    return r


def allocate_payment(amount_cents: int, funds_due_cents: int, funds_paid_cents: int) -> tuple[int, int]:
    """Split a payment between client funds (first) and MATUVU revenue.

    Client funds are covered first because the merchandise must be purchased
    with the client's money before any service revenue is recognised.
    """
    remaining_funds = max(0, funds_due_cents - funds_paid_cents)
    fund_part = min(amount_cents, remaining_funds)
    return fund_part, amount_cents - fund_part


def split_service_revenue(revenue_cents: int, components: dict[str, int]) -> dict[str, int]:
    """Distribute a revenue amount across service components proportionally (exact sum)."""
    total = sum(v for v in components.values() if v > 0)
    if total <= 0 or revenue_cents == 0:
        return {"service": revenue_cents} if revenue_cents else {}
    out: dict[str, int] = {}
    allocated = 0
    items = [(k, v) for k, v in components.items() if v > 0]
    for i, (k, v) in enumerate(items):
        part = revenue_cents - allocated if i == len(items) - 1 else (revenue_cents * v) // total
        out[k] = part
        allocated += part
    return {k: v for k, v in out.items() if v}
