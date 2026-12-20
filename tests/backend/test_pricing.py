"""Pure pricing engine — business plan rules (commission tiers, 650 HTG/lb, rounding)."""
import pytest

from backend.app.services.pricing import (LineInput, PricingError, QuoteInput, allocate_payment, billed_pounds,
                                          compute_quote, convert_to_htg, percent_of, split_service_revenue)

RATE = 1_305_000  # 130.50 HTG / USD


def q(client_bp, fixed, **kw):
    lines = kw.pop("lines", [LineInput("Sac", 1, 10_000, "USD", 300)])  # 100 USD, 3 lb
    return QuoteInput(client_type="x", lines=lines, rate_x10000=RATE, commission_bp=client_bp,
                      commission_fixed_cents=fixed, transport_rate_cents=65_000, **kw)


def test_conversion_and_rounding():
    assert convert_to_htg(10_000, RATE) == 1_305_000  # 100 USD -> 13 050 HTG
    assert convert_to_htg(1, RATE) == 131  # 0.01 USD -> 1.305 HTG, half-up
    assert percent_of(1_305_000, 1_000) == 130_500
    assert percent_of(5, 1_000) == 1  # 0.5 cent rounds half up


@pytest.mark.parametrize("w,billed", [(0, 0), (1, 1), (100, 1), (101, 2), (150, 2), (300, 3)])
def test_billed_pounds_rounds_up(w, billed):
    assert billed_pounds(w) == billed


def test_individual_example_from_home_page():
    r = compute_quote(q(1_000, 0, customs_cents=100_000))
    assert r.merchandise_cents == 1_305_000
    assert r.commission_cents == 130_500  # 10 %
    assert r.transport_cents == 195_000  # 3 lb x 650
    assert r.client_funds_cents == 1_405_000  # goods + customs
    assert r.total_cents == 1_730_500  # 17 305 HTG


def test_entrepreneur_and_institution_tiers():
    ent = compute_quote(q(700, 100_000))
    assert ent.commission_cents == 91_350 + 100_000  # 7 % + 1 000 HTG
    inst = compute_quote(q(600, 150_000))
    assert inst.commission_cents == 78_300 + 150_000  # 6 % + 1 500 HTG


def test_commission_base_includes_vendor_shipping_and_tax_but_not_customs():
    r = compute_quote(q(1_000, 0, foreign_shipping_cents=1_000, foreign_tax_cents=500, customs_cents=50_000))
    base = 1_305_000 + 130_500 + 65_250
    assert r.commission_cents == percent_of(base, 1_000)
    assert r.client_funds_cents == base + 50_000


def test_discount_reduces_service_only_and_is_capped():
    r = compute_quote(q(1_000, 0, discount_cents=30_000))
    assert r.client_funds_cents == 1_305_000
    assert r.service_cents == 130_500 + 195_000 - 30_000
    with pytest.raises(PricingError):
        compute_quote(q(1_000, 0, discount_cents=10_000_000))


def test_htg_line_not_converted_and_weight_sums_quantity():
    r = compute_quote(q(1_000, 0, lines=[LineInput("Local", 2, 50_000, "HTG", 60)]))
    assert r.merchandise_cents == 100_000
    assert r.total_weight_lb_x100 == 120 and r.billed_weight_lb == 2


@pytest.mark.parametrize("bad", [dict(rate_x10000=0), dict(lines=[]), dict(handling_cents=-1)])
def test_invalid_inputs(bad):
    base = dict(client_type="x", lines=[LineInput("A", 1, 100)], rate_x10000=RATE, commission_bp=1_000,
                commission_fixed_cents=0, transport_rate_cents=65_000)
    base.update(bad)
    with pytest.raises(PricingError):
        compute_quote(QuoteInput(**base))


def test_payment_allocation_fills_client_funds_first():
    assert allocate_payment(1_000, 800, 0) == (800, 200)
    assert allocate_payment(500, 800, 0) == (500, 0)
    assert allocate_payment(500, 800, 600) == (200, 300)
    assert allocate_payment(500, 800, 800) == (0, 500)


def test_split_service_revenue_is_exact():
    parts = split_service_revenue(1_000, {"commission": 333, "transport": 333, "handling": 334})
    assert sum(parts.values()) == 1_000
