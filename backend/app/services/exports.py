"""CSV (standard library) and Excel (openpyxl) exports."""
from __future__ import annotations

import csv
import io
from datetime import date, datetime
from typing import Any, Callable

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m

Money = "money"


def _money(v: int | None) -> float | None:
    return None if v is None else round(v / 100, 2)


def _attr(name: str) -> Callable[[Any], Any]:
    return lambda o: getattr(o, name)


def _client_name(o) -> str:
    c = getattr(o, "client", None)
    return c.full_name if c else ""


# entity -> (model, [(header, getter, kind)])
SPECS: dict[str, tuple[type, list[tuple[str, Callable, str | None]]]] = {
    "clients": (m.Client, [("Code", _attr("code"), None), ("Nom", _attr("full_name"), None),
                           ("Type", _attr("client_type"), None), ("Entreprise", _attr("company_name"), None),
                           ("Téléphone", _attr("phone"), None), ("WhatsApp", _attr("whatsapp"), None),
                           ("Courriel", _attr("email"), None), ("Adresse", _attr("address"), None),
                           ("Ville", _attr("city"), None), ("Créé le", _attr("created_at"), None)]),
    "requests": (m.ServiceRequest, [("N°", _attr("number"), None), ("Client", _client_name, None),
                                    ("Titre", _attr("title"), None), ("Canal", _attr("channel"), None),
                                    ("Statut", _attr("status"), None), ("Lien", _attr("product_url"), None),
                                    ("Créée le", _attr("created_at"), None)]),
    "quotes": (m.Quote, [("N°", _attr("number"), None), ("Client", _client_name, None), ("Statut", _attr("status"), None),
                         ("Marchandises", _attr("merchandise_cents"), Money), ("Douane", _attr("customs_cents"), Money),
                         ("Commission", _attr("commission_cents"), Money), ("Transport", _attr("transport_cents"), Money),
                         ("Livraison", _attr("delivery_cents"), Money), ("Remise", _attr("discount_cents"), Money),
                         ("Total", _attr("total_cents"), Money), ("Valable jusqu'au", _attr("valid_until"), None),
                         ("Créé le", _attr("created_at"), None)]),
    "orders": (m.Order, [("N°", _attr("number"), None), ("Client", _client_name, None), ("Titre", _attr("title"), None),
                         ("Statut", _attr("status"), None), ("Fonds clients", _attr("client_funds_cents"), Money),
                         ("Services", _attr("service_cents"), Money), ("Total", _attr("total_cents"), Money),
                         ("Payé", _attr("paid_cents"), Money), ("Réf. fournisseur", _attr("supplier_order_ref"), None),
                         ("Créée le", _attr("created_at"), None)]),
    "payments": (m.Payment, [("N°", _attr("number"), None), ("Client", _client_name, None),
                             ("Montant", _attr("amount_cents"), Money), ("Mode", _attr("method"), None),
                             ("Référence", _attr("reference"), None), ("Statut", _attr("status"), None),
                             ("Fonds clients", _attr("fund_part_cents"), Money),
                             ("Chiffre d'affaires", _attr("revenue_part_cents"), Money),
                             ("Simulé", _attr("is_simulated"), None), ("Reçu le", _attr("received_at"), None)]),
    "parcels": (m.Parcel, [("Code", _attr("code"), None), ("Client", _client_name, None),
                           ("Description", _attr("description"), None), ("Statut", _attr("status"), None),
                           ("Suivi transporteur", _attr("carrier_tracking"), None), ("Rayon", _attr("shelf"), None),
                           ("Arrivé le", _attr("arrived_at"), None), ("Remis le", _attr("delivered_at"), None)]),
    "products": (m.Product, [("SKU", _attr("sku"), None), ("Nom", _attr("name"), None),
                             ("Catégorie", _attr("category"), None), ("Taille", _attr("size"), None),
                             ("Prix", _attr("price_cents"), Money), ("Coût", _attr("cost_cents"), Money),
                             ("Quantité", _attr("quantity"), None), ("Réservé", _attr("reserved_qty"), None)]),
    "sales": (m.Sale, [("N°", _attr("number"), None), ("Client", _attr("customer_name"), None),
                       ("Total", _attr("total_cents"), Money), ("Mode", _attr("payment_method"), None),
                       ("Date", _attr("created_at"), None)]),
    "reservations": (m.Reservation, [("N°", _attr("number"), None), ("Contact", _attr("contact_name"), None),
                                     ("Téléphone", _attr("contact_phone"), None), ("Quantité", _attr("quantity"), None),
                                     ("Statut", _attr("status"), None), ("Expire le", _attr("expires_at"), None)]),
    "deliveries": (m.Delivery, [("N°", _attr("number"), None), ("Client", _client_name, None), ("Mode", _attr("mode"), None),
                                ("Adresse", _attr("address"), None), ("Statut", _attr("status"), None),
                                ("Frais", _attr("fee_cents"), Money), ("Remis le", _attr("delivered_at"), None)]),
    "claims": (m.Claim, [("N°", _attr("number"), None), ("Client", _client_name, None), ("Catégorie", _attr("category"), None),
                         ("Objet", _attr("subject"), None), ("Statut", _attr("status"), None),
                         ("Échéance réponse", _attr("due_response_at"), None), ("Résolue le", _attr("resolved_at"), None)]),
    "revenues": (m.Revenue, [("N°", _attr("number"), None), ("Date", _attr("date"), None),
                             ("Catégorie", _attr("category"), None), ("Montant", _attr("amount_cents"), Money),
                             ("Description", _attr("description"), None)]),
    "expenses": (m.Expense, [("N°", _attr("number"), None), ("Date", _attr("date"), None),
                             ("Catégorie", _attr("category"), None), ("Montant", _attr("amount_cents"), Money),
                             ("Bénéficiaire", _attr("payee"), None), ("Mode", _attr("method"), None),
                             ("Description", _attr("description"), None)]),
    "funds": (m.ClientFundEntry, [("N°", _attr("number"), None), ("Date", _attr("date"), None),
                                  ("Client", _client_name, None), ("Type", _attr("kind"), None),
                                  ("Montant", _attr("amount_cents"), Money), ("Référence", _attr("reference"), None),
                                  ("Description", _attr("description"), None)]),
    "suppliers": (m.Supplier, [("Nom", _attr("name"), None), ("Type", _attr("kind"), None), ("Pays", _attr("country"), None),
                               ("Site", _attr("website"), None), ("Fiabilité", _attr("reliability"), None)]),
    "forwarders": (m.Forwarder, [("Nom", _attr("name"), None), ("Ville", _attr("city"), None),
                                 ("Coût / lb", _attr("cost_per_lb_cents"), Money), ("Téléphone", _attr("phone"), None)]),
}


def rows_for(db: Session, entity: str) -> tuple[list[str], list[list[Any]]]:
    model, cols = SPECS[entity]
    objs = db.execute(select(model).order_by(model.id)).unique().scalars().all()
    headers = [h for h, _, _ in cols]
    rows = []
    for o in objs:
        row = []
        for _, getter, kind in cols:
            v = getter(o)
            row.append(_money(v) if kind == Money else v)
        rows.append(row)
    return headers, rows


def _fmt(v: Any) -> Any:
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d %H:%M")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, bool):
        return "oui" if v else "non"
    if isinstance(v, float):
        return f"{v:.2f}".replace(".", ",")
    return "" if v is None else v


def to_csv(headers: list[str], rows: list[list[Any]]) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";", quoting=csv.QUOTE_MINIMAL)
    w.writerow(headers)
    for r in rows:
        w.writerow([_fmt(v) for v in r])
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def to_xlsx(title: str, headers: list[str], rows: list[list[Any]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="793B4C")
        cell.alignment = Alignment(vertical="center")
    for r in rows:
        ws.append([v.replace(tzinfo=None) if isinstance(v, datetime) else v for v in r])
    for i, h in enumerate(headers, start=1):
        width = max([len(str(h))] + [len(str(r[i - 1])) for r in rows[:200] if r[i - 1] is not None]) + 2
        ws.column_dimensions[get_column_letter(i)].width = min(width, 50)
    ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def report_rows(report: dict) -> tuple[list[str], list[list[Any]]]:
    rows: list[list[Any]] = []
    for k, v in report["summary"].items():
        rows.append(["Synthèse", k, _money(v)])
    for k, v in report["revenue_by_category"].items():
        rows.append(["Recettes", k, _money(v)])
    for k, v in report["expense_by_category"].items():
        rows.append(["Dépenses", k, _money(v)])
    for k, v in report["activity"].items():
        rows.append(["Activité", k, v])
    return ["Section", "Indicateur", "Valeur"], rows
