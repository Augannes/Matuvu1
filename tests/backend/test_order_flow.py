"""Quote -> order -> payment -> purchase -> parcel -> delivery, with client funds kept apart from revenue."""
from conftest import make_order, make_quote


def test_quote_preview_matches_saved_quote(admin, new_client):
    c = new_client()
    body = {"client_id": c["id"], "lines": [{"description": "Sac", "quantity": 1, "unit_price_cents": 5000,
                                             "currency": "USD", "unit_weight_lb_x100": 150}]}
    preview = admin.ok("post", "/api/admin/quotes/preview", json=body)
    saved = make_quote(admin, c["id"])
    assert preview["total_cents"] == saved["total_cents"] == 847_750
    assert saved["status"] == "draft" and saved["number"].startswith("DEV-")


def test_entrepreneur_tier_applied_from_client_type(admin, new_client):
    c = new_client("entrepreneur")
    q = make_quote(admin, c["id"])
    assert q["commission_cents"] == 45_675 + 100_000  # 7 % of 6 525 HTG + 1 000 HTG


def test_full_order_flow(admin, new_client):
    c = new_client()
    q, o = make_order(admin, c["id"])
    assert o["status"] == "pending_payment" and o["total_cents"] == 847_750
    assert admin.ok("get", f"/api/admin/quotes/{q['id']}")["status"] == "accepted"

    # purchase is refused before full payment
    r = admin.post(f"/api/admin/orders/{o['id']}/purchase", json={"supplier_order_ref": "AMZ-1", "purchase_amount_cents": 600_000})
    assert r.status_code == 400 and r.json()["detail"] == "order.not_fully_paid"

    # partial payment: client funds are filled first, no revenue yet
    p1 = admin.ok("post", "/api/admin/payments", json={"client_id": c["id"], "order_id": o["id"], "amount_cents": 500_000,
                                                       "method": "cash"}, status=201)
    assert (p1["fund_part_cents"], p1["revenue_part_cents"]) == (500_000, 0)
    # overpayment refused
    r = admin.post("/api/admin/payments", json={"client_id": c["id"], "order_id": o["id"], "amount_cents": 999_999, "method": "cash"})
    assert r.status_code == 400 and r.json()["detail"] == "payment.exceeds_balance"
    p2 = admin.ok("post", "/api/admin/payments", json={"client_id": c["id"], "order_id": o["id"], "amount_cents": 347_750,
                                                       "method": "moncash", "reference": "MC-1"}, status=201)
    assert (p2["fund_part_cents"], p2["revenue_part_cents"]) == (152_500, 195_250)
    order = admin.ok("get", f"/api/admin/orders/{o['id']}")
    assert order["status"] == "paid" and order["balance_due_cents"] == 0
    assert order["fund_balance_cents"] == 652_500

    revenues = admin.ok("get", "/api/admin/revenues?page_size=100")["items"]
    assert sum(r["amount_cents"] for r in revenues) == 195_250
    assert {r["category"] for r in revenues} <= {"commission", "transport", "handling", "delivery"}

    # cannot buy for more than the client funds available
    r = admin.post(f"/api/admin/orders/{o['id']}/purchase", json={"supplier_order_ref": "AMZ-1", "purchase_amount_cents": 700_000})
    assert r.status_code == 400 and r.json()["detail"] == "funds.insufficient"
    admin.ok("post", f"/api/admin/orders/{o['id']}/purchase", json={"supplier_order_ref": "AMZ-1", "purchase_amount_cents": 652_500})
    order = admin.ok("get", f"/api/admin/orders/{o['id']}")
    assert order["status"] == "purchased" and order["fund_balance_cents"] == 0

    # documents
    inv = admin.ok("post", f"/api/admin/orders/{o['id']}/invoice", status=(200, 201))
    pdf = admin.get(f"/api/admin/documents/{inv['id']}/download")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    rec = admin.ok("post", f"/api/admin/payments/{p2['id']}/receipt", status=(200, 201))
    assert admin.get(f"/api/admin/documents/{rec['id']}/download").content.startswith(b"%PDF")

    # logistics
    for st in ("shipped", "in_transit", "arrived"):
        admin.ok("post", f"/api/admin/orders/{o['id']}/status", json={"status": st})
    parcel = admin.ok("post", "/api/admin/parcels", json={"client_id": c["id"], "order_id": o["id"], "description": "Sac",
                                                          "declared_weight_lb_x100": 150}, status=201)
    assert parcel["code"].startswith("COL-") and parcel["status"] == "expected"
    admin.ok("post", f"/api/admin/parcels/{parcel['id']}/status", json={"status": "at_forwarder", "location": "Miami"})
    admin.ok("post", f"/api/admin/parcels/{parcel['id']}/status", json={"status": "in_transit"})
    rec = admin.ok("post", f"/api/admin/parcels/{parcel['id']}/receive", json={"received_weight_lb_x100": 160, "condition": "ok",
                                                                                "shelf": "A1"})
    assert rec["status"] == "arrived"
    admin.ok("post", f"/api/admin/parcels/{parcel['id']}/status", json={"status": "ready"})
    label = admin.ok("post", f"/api/admin/parcels/{parcel['id']}/label", status=(200, 201))
    assert label["id"]

    # public tracking shows public events only, no personal data
    t = admin.ok("get", f"/api/tracking/{parcel['code']}")
    assert t["status"] == "ready" and "client_name" not in t and "phone" not in str(t)

    d = admin.ok("post", "/api/admin/deliveries", json={"client_id": c["id"], "parcel_id": parcel["id"], "mode": "pickup"}, status=201)
    admin.ok("post", f"/api/admin/deliveries/{d['id']}/complete", json={"recipient_name": "Client Test"})
    assert admin.ok("get", f"/api/admin/parcels/{parcel['id']}")["status"] == "delivered"


def test_reject_and_delete_quote(admin, new_client):
    c = new_client()
    q = make_quote(admin, c["id"])
    admin.ok("delete", f"/api/admin/quotes/{q['id']}")
    q2 = make_quote(admin, c["id"])
    admin.ok("post", f"/api/admin/quotes/{q2['id']}/send")
    admin.ok("post", f"/api/admin/quotes/{q2['id']}/reject", json={"reason": "trop cher"})
    r = admin.post(f"/api/admin/quotes/{q2['id']}/accept")
    assert r.status_code == 400


def test_cancel_order_and_payment_rejection(admin, new_client):
    c = new_client()
    _, o = make_order(admin, c["id"])
    admin.ok("post", f"/api/admin/orders/{o['id']}/status", json={"status": "cancelled"})
    r = admin.post("/api/admin/payments", json={"client_id": c["id"], "order_id": o["id"], "amount_cents": 100, "method": "cash"})
    assert r.status_code == 400 and r.json()["detail"] == "order.cancelled"


def test_simulated_payment_requires_demo_mode(admin, new_client):
    c = new_client()
    _, o = make_order(admin, c["id"])
    body = {"client_id": c["id"], "order_id": o["id"], "amount_cents": 1000, "method": "moncash", "simulated": True}
    r = admin.post("/api/admin/payments", json=body)
    assert r.status_code == 400 and r.json()["detail"] == "payment.simulation_requires_demo_mode"
    admin.ok("put", "/api/admin/settings/integrations", json={"mode": "demo"})
    p = admin.ok("post", "/api/admin/payments", json=body, status=201)
    assert p["is_simulated"] is True and p["is_demo"] is True


def test_fund_balances_and_manual_movement(admin, new_client):
    c = new_client()
    admin.ok("post", "/api/admin/funds", json={"client_id": c["id"], "kind": "deposit", "amount_cents": 10_000,
                                               "description": "Avance client"}, status=201)
    bal = admin.ok("get", "/api/admin/funds/balances")
    assert bal["total_cents"] == 10_000
