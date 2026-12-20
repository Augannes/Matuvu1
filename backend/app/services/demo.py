"""Demonstration data, flagged ``is_demo`` so it can be removed without touching real data.

All demo records are created through the real business services, so they obey
the same rules (pricing, client funds, stock) as production data.
"""
from __future__ import annotations

import random
from datetime import date, timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..config import runtime
from ..database.base import utcnow
from .. import models as m
from ..security.passwords import hash_password
from . import audit, logistics, orders, stock
from .bootstrap import role_by_code

DEMO_CLIENT_PASSWORD_HINT = "demo-client"


def has_demo_data(db: Session) -> bool:
    return db.execute(select(m.Client.id).where(m.Client.is_demo.is_(True)).limit(1)).first() is not None


def load_demo_data(db: Session, *, user_id: int | None, client_password: str | None = None) -> dict:
    if has_demo_data(db):
        return {"loaded": False}
    rng = random.Random(2027)

    sups = [m.Supplier(name=n, kind=k, country=c, website=w, reliability=r, is_demo=True) for n, k, c, w, r in [
        ("Amazon", "platform", "États-Unis", "https://www.amazon.com", 5),
        ("Walmart", "platform", "États-Unis", "https://www.walmart.com", 4),
        ("Shein", "platform", "Chine", "https://www.shein.com", 3),
        ("Grossiste Miami Wear (démo)", "wholesaler", "États-Unis", None, 4),
    ]]
    db.add_all(sups)
    fwd = m.Forwarder(name="Transitaire Floride (démo)", city="Miami", country="États-Unis", cost_per_lb_cents=42_000,
                      transit_days=7, insurance=True, address="Adresse fictive de démonstration", is_demo=True)
    db.add(fwd)
    db.flush()

    people = [
        ("Nadège Pierre (démo)", "individual", "Pétion-Ville", "+509 0000-0001"),
        ("Jean-Robert Louis (démo)", "entrepreneur", "Delmas 33", "+509 0000-0002"),
        ("Boutique Bèl Rad (démo)", "entrepreneur", "Delmas 75", "+509 0000-0003"),
        ("École Saint-Esprit (démo)", "institution", "Tabarre", "+509 0000-0004"),
        ("Fabienne Joseph (démo)", "individual", "Carrefour", "+509 0000-0005"),
    ]
    clients = []
    client_role = role_by_code(db, "client")
    for i, (name, ctype, city, phone) in enumerate(people):
        user = None
        if i == 0 and client_password:
            user = m.User(email="client@demo.matuvu", full_name=name, password_hash=hash_password(client_password),
                          role_id=client_role.id, is_demo=True)
            db.add(user)
            db.flush()
        c = orders.create_client(db, full_name=name, client_type=ctype, phone=phone, whatsapp=phone, city=city,
                                 address=f"{city}, Haïti", email=f"client{i + 1}@demo.matuvu",
                                 company_name=name if ctype != "individual" else None,
                                 user_id=user.id if user else None, is_demo=True)
        clients.append(c)

    catalog = [
        ("Robe d'été fleurie", "women", "M", 250_000), ("Chemise lin homme", "men", "L", 220_000),
        ("Ensemble enfant 2 pièces", "children", "6A", 150_000), ("Jean slim femme", "women", "S", 280_000),
        ("Polo classique", "men", "M", 180_000), ("Sac à main cuir synthétique", "accessories", None, 320_000),
    ]
    products = []
    for i, (name, cat, size, price) in enumerate(catalog):
        p = m.Product(sku=f"DEMO-{i + 1:03d}", name=name, category=cat, size=size, price_cents=price,
                      cost_cents=int(price * 0.65), quantity=0, low_stock_threshold=2, is_demo=True,
                      description="Article de démonstration")
        db.add(p)
        db.flush()
        stock.adjust_stock(db, p, kind="in", quantity=rng.randint(1, 12), reason="Stock initial (démo)", user_id=user_id)
        products.append(p)

    scenarios = [
        # client index, description, price USD cents, qty, weight lb x100, target stage
        (0, "Téléphone reconditionné 128 Go", 18_999, 1, 150, "delivered"),
        (1, "Lot de 20 t-shirts unis", 4_500, 20, 40, "ready"),
        (2, "Perruques synthétiques (lot)", 2_500, 10, 60, "in_transit"),
        (3, "Fournitures scolaires (cartons)", 15_000, 4, 900, "purchased"),
        (4, "Mixeur de cuisine", 6_999, 1, 600, "paid"),
        (1, "Imprimante d'étiquettes", 12_900, 1, 450, "pending_payment"),
        (0, "Montre connectée", 9_900, 1, 80, "sent"),
    ]
    for ci, desc, price, qty, w, stage in scenarios:
        c = clients[ci]
        req = orders.create_request(db, c, title=desc, channel=rng.choice(["web", "whatsapp", "store"]),
                                    product_url="https://www.example.com/produit-demo", quantity=qty,
                                    estimated_price_cents=price, user_id=user_id)
        q = orders.create_quote(db, c, [{"description": desc, "quantity": qty, "unit_price_cents": price,
                                         "currency": "USD", "unit_weight_lb_x100": w, "supplier_id": sups[0].id}],
                                orders.QuoteOptions(customs_cents=rng.choice([0, 150_000, 300_000]),
                                                    delivery_mode="home" if ci in (0, 3) else "pickup"),
                                user_id=user_id, request=req)
        orders.send_quote(db, q, user_id=user_id)
        if stage == "sent":
            continue
        o = orders.accept_quote(db, q, user_id=user_id)
        o.forwarder_id = fwd.id
        if stage == "pending_payment":
            orders.record_payment(db, client=c, order=o, amount_cents=o.total_cents // 2, method="moncash",
                                  reference="DEMO-MC-0001", user_id=user_id)
            continue
        orders.record_payment(db, client=c, order=o, amount_cents=o.total_cents, method=rng.choice(["cash", "moncash", "natcash", "transfer"]),
                              reference=f"DEMO-{o.number}", user_id=user_id)
        if stage == "paid":
            continue
        orders.mark_purchased(db, o, supplier_order_ref=f"DEMO-AMZ-{rng.randint(10000, 99999)}",
                              purchase_amount_cents=o.client_funds_cents - q.customs_cents, supplier_id=sups[0].id,
                              user_id=user_id)
        if stage == "purchased":
            continue
        parcel = logistics.create_parcel(db, client=c, order=o, description=desc, forwarder_id=fwd.id,
                                         carrier_tracking=f"1Z{rng.randint(10**9, 10**10)}",
                                         declared_weight_lb_x100=w * qty, user_id=user_id)
        logistics.update_parcel_status(db, parcel, "at_forwarder", location="Miami, FL", user_id=user_id)
        logistics.update_parcel_status(db, parcel, "in_transit", location="Miami → Port-au-Prince", user_id=user_id)
        if stage == "in_transit":
            continue
        logistics.receive_parcel(db, parcel, received_weight_lb_x100=w * qty, condition="ok", shelf=f"A-{ci + 1}",
                                 photo_id=None, note="Colis en bon état", user_id=user_id)
        logistics.update_parcel_status(db, parcel, "ready", location="MATUVU Delmas", user_id=user_id)
        if stage == "ready":
            continue
        d = logistics.create_delivery(db, client=c, mode="home", parcel=parcel, courier="Livreur moto (démo)",
                                      user_id=user_id)
        logistics.complete_delivery(db, d, recipient_name=c.full_name, recipient_id_doc="CIN démo", collect_fee=False,
                                    user_id=user_id)

    stock.create_sale(db, items=[{"product_id": products[0].id, "quantity": 1}], client_id=clients[4].id,
                      customer_name=clients[4].full_name, payment_method="cash", payment_reference=None, user_id=user_id)
    stock.create_reservation(db, product=products[1], quantity=1, contact_name=clients[0].full_name,
                             contact_phone=clients[0].phone, client=clients[0], notes="Réservation démo",
                             user_id=user_id)
    logistics.create_claim(db, client=clients[2], subject="Retard de livraison (démo)", category="delay",
                           description="Le colis n'est pas encore arrivé, pouvez-vous vérifier ?",
                           author_name=clients[2].full_name)

    today = date.today()
    expense_plan = [("rent", 3_000_000, "Loyer du local — Delmas"), ("salaries", 9_200_000, "Salaires"),
                    ("utilities", 1_700_000, "Électricité, eau, carburant"), ("advertising", 1_500_000, "Publicité")]
    for months_back in range(0, 4):
        d = (today.replace(day=1) - timedelta(days=30 * months_back)).replace(day=5)
        for cat, amount, label in expense_plan:
            db.add(m.Expense(number=orders.next_number(db, "expense"), date=d, category=cat, amount_cents=amount,
                             description=f"{label} (démo)", method="transfer", recorded_by=user_id, is_demo=True))
    # spread demo revenues over the last months for the charts
    revs = db.execute(select(m.Revenue).where(m.Revenue.is_demo.is_(True))).scalars().all()
    for i, r in enumerate(revs):
        r.date = today - timedelta(days=(i * 13) % 110)
    db.flush()
    audit.record(db, "data", "demo.load", user_id=user_id)
    return {"loaded": True, "clients": len(clients), "products": len(products)}


def delete_demo_data(db: Session, *, user_id: int | None) -> dict:
    counts: dict[str, int] = {}

    def rm(model, *extra):
        res = db.execute(delete(model).where(model.is_demo.is_(True), *extra))
        counts[model.__tablename__] = res.rowcount or 0

    docs = db.execute(select(m.Document).where(m.Document.is_demo.is_(True))).scalars().all()
    root = runtime.require_paths().documents
    for d in docs:
        (root / d.file_name).unlink(missing_ok=True)
    rm(m.Document)
    rm(m.Notification)
    rm(m.Revenue)
    rm(m.ClientFundEntry)
    rm(m.Payment)
    for model in (m.Claim, m.Delivery):
        rm(model)
    demo_parcels = select(m.Parcel.id).where(m.Parcel.is_demo.is_(True))
    db.execute(delete(m.TrackingEvent).where(m.TrackingEvent.parcel_id.in_(demo_parcels)))
    rm(m.Parcel)
    rm(m.Order)
    demo_quotes = select(m.Quote.id).where(m.Quote.is_demo.is_(True))
    db.execute(delete(m.QuoteLine).where(m.QuoteLine.quote_id.in_(demo_quotes)))
    rm(m.Quote)
    rm(m.ServiceRequest)
    demo_sales = select(m.Sale.id).where(m.Sale.is_demo.is_(True))
    db.execute(delete(m.SaleLine).where(m.SaleLine.sale_id.in_(demo_sales)))
    rm(m.Sale)
    rm(m.Reservation)
    rm(m.StockMovement)
    rm(m.Product)
    rm(m.Expense)
    rm(m.Client)
    db.execute(update(m.AuditLog).where(m.AuditLog.user_id.in_(select(m.User.id).where(m.User.is_demo.is_(True))))
               .values(user_id=None))
    rm(m.User)
    rm(m.Supplier)
    rm(m.Forwarder)
    rm(m.ContactMessage)
    audit.record(db, "data", "demo.delete", user_id=user_id, details=counts)
    return counts


def ensure_demo_environment(db: Session, password: str) -> None:
    """Used by ``MATUVU.exe --demo``: separate data folder, demo admin + demo client."""
    from .bootstrap import ensure_roles
    from . import settings_service

    ensure_roles(db)
    if not settings_service.is_setup_complete(db):
        admin = m.User(email="admin@demo.matuvu", full_name="Administrateur démo", password_hash=hash_password(password),
                       role_id=role_by_code(db, "admin").id, is_demo=False)
        db.add(admin)
        db.flush()
        settings_service.put(db, "company", {"name": "MATUVU (démonstration)"})
        settings_service.put(db, "integrations", {"mode": "demo"})
        settings_service.put(db, "setup", {"completed": True, "completed_at": utcnow().isoformat(timespec="seconds")})
        load_demo_data(db, user_id=admin.id, client_password=password)
