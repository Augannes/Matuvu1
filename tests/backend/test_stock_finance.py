"""Boutique stock, sales, reservations, expenses/revenues, reports and exports."""
import csv
import io
from datetime import date

from openpyxl import load_workbook


def product(admin, qty=5, price=250_000):
    p = admin.ok("post", "/api/admin/products", json={"sku": "ROBE-01", "name": "Robe test", "price_cents": price,
                                                      "cost_cents": 150_000, "category": "women"}, status=201)
    if qty:
        admin.ok("post", f"/api/admin/products/{p['id']}/stock", json={"kind": "in", "quantity": qty, "reason": "Arrivage"})
    return p


def test_stock_movements_and_limits(admin):
    p = product(admin, qty=3)
    assert admin.ok("get", f"/api/admin/products/{p['id']}")["quantity"] == 3
    r = admin.post(f"/api/admin/products/{p['id']}/stock", json={"kind": "out", "quantity": 10})
    assert r.status_code == 400 and r.json()["detail"] == "stock.insufficient"
    admin.ok("post", f"/api/admin/products/{p['id']}/stock", json={"kind": "adjust", "quantity": 2, "reason": "Inventaire"})
    assert admin.ok("get", f"/api/admin/products/{p['id']}")["quantity"] == 2
    moves = admin.ok("get", f"/api/admin/stock-movements?product_id={p['id']}")["items"]
    assert len(moves) >= 2


def test_sale_decrements_stock_and_records_revenue(admin):
    p = product(admin, qty=2)
    s = admin.ok("post", "/api/admin/sales", json={"items": [{"product_id": p["id"], "quantity": 2}],
                                                   "customer_name": "Passante", "payment_method": "cash"}, status=201)
    assert s["total_cents"] == 500_000 and s["number"]
    assert admin.ok("get", f"/api/admin/products/{p['id']}")["quantity"] == 0
    rev = admin.ok("get", "/api/admin/revenues?page_size=50")["items"]
    assert any(r["category"] == "direct_sale" and r["amount_cents"] == 500_000 for r in rev)
    r = admin.post("/api/admin/sales", json={"items": [{"product_id": p["id"], "quantity": 1}]})
    assert r.status_code == 400 and r.json()["detail"] == "stock.insufficient"
    rec = admin.ok("post", f"/api/admin/sales/{s['id']}/receipt", status=(200, 201))
    assert admin.get(f"/api/admin/documents/{rec['id']}/download").content.startswith(b"%PDF")


def test_public_reservation_holds_stock_then_collect(admin, anon):
    p = product(admin, qty=1)
    res = anon.ok("post", "/api/reservations", json={"product_id": p["id"], "quantity": 1, "contact_name": "Ana",
                                                     "contact_phone": "+509 3777 8888"}, status=201)
    assert res["number"].startswith("RES-")
    pub = anon.ok("get", "/api/products")
    items = pub["items"] if isinstance(pub, dict) else pub
    assert next(x for x in items if x["id"] == p["id"])["available"] == 0
    r = anon.post("/api/reservations", json={"product_id": p["id"], "quantity": 1, "contact_name": "Bob",
                                             "contact_phone": "+509 3777 9999"})
    assert r.status_code == 400
    rid = admin.ok("get", "/api/admin/reservations")["items"][0]["id"]
    admin.ok("post", f"/api/admin/reservations/{rid}/status", json={"status": "confirmed"})
    admin.ok("post", f"/api/admin/reservations/{rid}/status", json={"status": "collected", "payment_method": "moncash"})
    assert admin.ok("get", f"/api/admin/products/{p['id']}")["quantity"] == 0
    assert admin.ok("get", "/api/admin/sales")["total"] == 1


def test_cancelled_reservation_releases_stock(admin, anon):
    p = product(admin, qty=1)
    anon.ok("post", "/api/reservations", json={"product_id": p["id"], "contact_name": "Ana", "contact_phone": "+509 3777 8888"},
            status=201)
    rid = admin.ok("get", "/api/admin/reservations")["items"][0]["id"]
    admin.ok("post", f"/api/admin/reservations/{rid}/status", json={"status": "cancelled"})
    pub = anon.ok("get", "/api/products")
    items = pub["items"] if isinstance(pub, dict) else pub
    assert next(x for x in items if x["id"] == p["id"])["available"] == 1


def test_expenses_revenues_report_and_exports(admin):
    today = date.today().isoformat()
    admin.ok("post", "/api/admin/expenses", json={"date": today, "category": "rent", "amount_cents": 1_500_000,
                                                  "description": "Loyer boutique", "method": "cash"}, status=201)
    admin.ok("post", "/api/admin/revenues", json={"date": today, "category": "other", "amount_cents": 400_000,
                                                  "description": "Recette diverse"}, status=201)
    rep = admin.ok("get", f"/api/admin/reports/financial?start={today}&end={today}")
    flat = str(rep)
    assert "1500000" in flat and "400000" in flat

    pdf = admin.get(f"/api/admin/reports/financial/export?fmt=pdf&start={today}&end={today}")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    xl = admin.get(f"/api/admin/reports/financial/export?fmt=xlsx&start={today}&end={today}")
    assert xl.status_code == 200
    load_workbook(io.BytesIO(xl.content))
    c = admin.get("/api/admin/exports/expenses?fmt=csv")
    assert c.status_code == 200
    rows = list(csv.reader(io.StringIO(c.content.decode("utf-8-sig")), delimiter=";" if b";" in c.content[:200] else ","))
    assert len(rows) == 2 and "Loyer boutique" in str(rows[1])
    for entity in ("clients", "orders", "payments", "parcels", "products", "funds"):
        assert admin.get(f"/api/admin/exports/{entity}?fmt=xlsx").status_code == 200
    assert admin.get("/api/admin/exports/users?fmt=xlsx").status_code == 404


def test_revenues_cannot_be_deleted(admin):
    today = date.today().isoformat()
    r = admin.ok("post", "/api/admin/revenues", json={"date": today, "category": "other", "amount_cents": 100,
                                                      "description": "Test"}, status=201)
    assert admin.delete(f"/api/admin/revenues/{r['id']}").status_code in (404, 405)
