"""PDF documents (ReportLab): quotes, invoices, receipts, delivery notes, parcel labels, reports.

Fonts (Inter, Plus Jakarta Sans — SIL OFL) are embedded from resources/fonts so that
documents look the same on every machine, without Internet access.
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path

from reportlab.graphics.barcode import code128, qr
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4, A6, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from ..config import resources_dir, runtime
from ..models import Client, Delivery, Document, Order, Parcel, Payment, Quote, Sale, Upload
from . import settings_service
from .notifications import format_htg

BORDEAUX = colors.HexColor("#793B4C")
DEEP = colors.HexColor("#592735")
ANTHRACITE = colors.HexColor("#222222")
CHAMPAGNE = colors.HexColor("#C8A57A")
IVORY = colors.HexColor("#FAF7F2")

_fonts_ready = False

LABELS_FR = {
    "draft": "brouillon", "sent": "envoyé", "accepted": "accepté", "rejected": "refusé", "expired": "expiré",
    "pending_payment": "en attente de paiement", "paid": "payée", "purchased": "achetée", "shipped": "expédiée",
    "in_transit": "en transit", "arrived": "arrivée en Haïti", "ready": "disponible", "delivered": "remise",
    "closed": "clôturée", "cancelled": "annulée", "cash": "espèces", "moncash": "MonCash", "natcash": "NatCash",
    "card": "carte", "transfer": "virement", "cheque": "chèque", "ok": "bon état", "damaged": "endommagé",
    "incomplete": "incomplet",
}


def fr(code: str | None) -> str:
    return LABELS_FR.get(code or "", code or "")


def _register_fonts() -> tuple[str, str, str]:
    global _fonts_ready
    fonts = resources_dir() / "fonts"
    if not _fonts_ready:
        try:
            pdfmetrics.registerFont(TTFont("Inter", str(fonts / "Inter_400Regular.ttf")))
            pdfmetrics.registerFont(TTFont("Inter-SemiBold", str(fonts / "Inter_600SemiBold.ttf")))
            pdfmetrics.registerFont(TTFont("Jakarta-Bold", str(fonts / "PlusJakartaSans_800ExtraBold.ttf")))
            _fonts_ready = True
        except Exception:  # pragma: no cover - fonts missing: fall back to core fonts
            return "Helvetica", "Helvetica-Bold", "Helvetica-Bold"
    return "Inter", "Inter-SemiBold", "Jakarta-Bold"


def _styles():
    body, semi, title = _register_fonts()
    return {
        "body": ParagraphStyle("body", fontName=body, fontSize=9, leading=12, textColor=ANTHRACITE),
        "small": ParagraphStyle("small", fontName=body, fontSize=7.5, leading=10, textColor=colors.HexColor("#555555")),
        "semi": ParagraphStyle("semi", fontName=semi, fontSize=9, leading=12, textColor=ANTHRACITE),
        "h1": ParagraphStyle("h1", fontName=title, fontSize=20, leading=24, textColor=DEEP),
        "h2": ParagraphStyle("h2", fontName=title, fontSize=12, leading=16, textColor=BORDEAUX, spaceBefore=6),
        "brand": ParagraphStyle("brand", fontName=title, fontSize=22, leading=26, textColor=BORDEAUX),
        "right": ParagraphStyle("right", fontName=body, fontSize=9, leading=12, alignment=TA_RIGHT),
        "fonts": (body, semi, title),
    }


def _company(db: Session) -> dict:
    return settings_service.get(db, "company")


def _logo(db: Session, company: dict):
    up_id = company.get("logo_upload_id")
    if up_id:
        up = db.get(Upload, up_id)
        if up and up.content_type in ("image/png", "image/jpeg"):
            path = runtime.require_paths().uploads / up.stored_name
            if path.exists():
                img = Image(str(path))
                ratio = img.imageWidth / float(img.imageHeight or 1)
                img.drawHeight = 16 * mm
                img.drawWidth = 16 * mm * ratio
                return img
    return None


def _header(db: Session, st, title: str, number: str, date: datetime) -> list:
    company = _company(db)
    logo = _logo(db, company)
    brand = logo or Paragraph(company.get("name") or "MATUVU", st["brand"])
    info = "<br/>".join(x for x in [
        company.get("legal_name"), company.get("address"), company.get("city"),
        " · ".join(x for x in [company.get("phone"), company.get("email")] if x),
        f"NIF : {company['nif']}" if company.get("nif") else "",
    ] if x)
    left = [brand, Paragraph(info, st["small"])]
    right = [Paragraph(title, st["h1"]), Paragraph(f"N° <b>{number}</b><br/>Date : {date:%d/%m/%Y}", st["right"])]
    t = Table([[left, right]], colWidths=[95 * mm, 85 * mm])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (1, 0), (1, 0), "RIGHT")]))
    line = Table([[""]], colWidths=[180 * mm], rowHeights=[1.2 * mm])
    line.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), CHAMPAGNE)]))
    return [t, Spacer(1, 3 * mm), line, Spacer(1, 5 * mm)]


def _client_block(st, client: Client, extra: str = "") -> Table:
    lines = [f"<b>{client.full_name}</b>"]
    if client.company_name:
        lines.append(client.company_name)
    for v in (client.address, client.city, client.phone, client.email):
        if v:
            lines.append(v)
    lines.append(f"Code client : {client.code}")
    t = Table([[Paragraph("<br/>".join(lines), st["body"]), Paragraph(extra, st["body"])]],
              colWidths=[90 * mm, 90 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), IVORY), ("BOX", (0, 0), (0, 0), 0.5, CHAMPAGNE),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 8),
                           ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    return t


def _table(st, header: list[str], rows: list[list], widths: list[float], money_cols: tuple[int, ...] = ()) -> Table:
    body, semi, _ = st["fonts"]
    data = [header] + rows
    t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1)
    style = [
        ("FONTNAME", (0, 0), (-1, 0), semi), ("FONTNAME", (0, 1), (-1, -1), body),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BACKGROUND", (0, 0), (-1, 0), BORDEAUX), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, IVORY]),
        ("LINEBELOW", (0, -1), (-1, -1), 0.5, CHAMPAGNE), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    for c in money_cols:
        style.append(("ALIGN", (c, 0), (c, -1), "RIGHT"))
    t.setStyle(TableStyle(style))
    return t


def _totals(st, rows: list[tuple[str, str]], strong_last: bool = True) -> Table:
    body, semi, title = st["fonts"]
    t = Table([[a, b] for a, b in rows], colWidths=[60 * mm, 40 * mm], hAlign="RIGHT")
    style = [("FONTNAME", (0, 0), (-1, -1), body), ("FONTSIZE", (0, 0), (-1, -1), 9),
             ("ALIGN", (1, 0), (1, -1), "RIGHT"), ("TOPPADDING", (0, 0), (-1, -1), 3)]
    if strong_last:
        style += [("FONTNAME", (0, -1), (-1, -1), title), ("FONTSIZE", (0, -1), (-1, -1), 11),
                  ("TEXTCOLOR", (0, -1), (-1, -1), DEEP), ("LINEABOVE", (0, -1), (-1, -1), 1, BORDEAUX)]
    t.setStyle(TableStyle(style))
    return t


def _footer_cb(db: Session):
    company = _company(db)
    text = " · ".join(x for x in [company.get("name"), company.get("address"), company.get("phone"),
                                  company.get("whatsapp") and f"WhatsApp {company['whatsapp']}",
                                  company.get("email")] if x)

    def draw(canvas, doc):
        body, _, _ = _register_fonts()
        canvas.saveState()
        canvas.setFont(body, 7)
        canvas.setFillColor(colors.HexColor("#777777"))
        canvas.drawString(15 * mm, 10 * mm, text[:150])
        canvas.drawRightString(195 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    return draw


def _save(db: Session, story: list, *, kind: str, number: str, title: str, client_id: int | None,
          entity: str, entity_id: int, user_id: int | None, is_demo: bool, pagesize=A4) -> Document:
    folder = runtime.require_paths().documents / kind
    folder.mkdir(parents=True, exist_ok=True)
    file_name = f"{kind}/{number}-{datetime.now():%Y%m%d%H%M%S%f}.pdf"
    path = runtime.require_paths().documents / file_name
    doc = SimpleDocTemplate(str(path), pagesize=pagesize, leftMargin=15 * mm, rightMargin=15 * mm,
                            topMargin=14 * mm, bottomMargin=18 * mm, title=title, author="MATUVU")
    cb = _footer_cb(db)
    doc.build(story, onFirstPage=cb, onLaterPages=cb)
    rec = Document(kind=kind, number=number, title=title, client_id=client_id, entity=entity, entity_id=entity_id,
                   file_name=file_name, created_by=user_id, is_demo=is_demo)
    db.add(rec)
    db.flush()
    return rec


def document_path(doc: Document) -> Path:
    return runtime.require_paths().documents / doc.file_name


# --------------------------------------------------------------------------- quote
def quote_pdf(db: Session, q: Quote, user_id: int | None) -> Document:
    st = _styles()
    client = q.client
    rate = q.rate_x10000 / 10_000
    extra = (f"<b>Statut :</b> {fr(q.status)}<br/><b>Taux appliqué :</b> 1 USD = {rate:.4f} HTG<br/>"
             f"<b>Valable jusqu'au :</b> {q.valid_until:%d/%m/%Y %H:%M}" if q.valid_until else
             f"<b>Statut :</b> {fr(q.status)}<br/><b>Taux appliqué :</b> 1 USD = {rate:.4f} HTG")
    story = _header(db, st, "DEVIS", q.number, q.created_at) + [_client_block(st, client, extra), Spacer(1, 6 * mm)]
    rows = []
    for ln in q.lines:
        unit = f"{ln.unit_price_cents / 100:,.2f} {ln.currency}".replace(",", " ")
        rows.append([Paragraph(ln.description, st["body"]), ln.quantity, unit,
                     f"{ln.unit_weight_lb_x100 / 100:.2f}", format_htg(ln.line_total_htg_cents)])
    story.append(_table(st, ["Article", "Qté", "Prix unitaire", "Poids (lb)", "Total HTG"], rows,
                        [80, 14, 30, 22, 34], money_cols=(2, 3, 4)))
    story.append(Spacer(1, 5 * mm))
    tier = f"{q.commission_bp / 100:g} %" + (f" + {format_htg(q.commission_fixed_cents)}" if q.commission_fixed_cents else "")
    totals = [("Prix des articles", format_htg(q.merchandise_cents))]
    if q.foreign_shipping_cents:
        totals.append(("Livraison du vendeur", format_htg(q.foreign_shipping_cents)))
    if q.foreign_tax_cents:
        totals.append(("Taxes du vendeur", format_htg(q.foreign_tax_cents)))
    totals.append(("Droits de douane (estim.)", format_htg(q.customs_cents)))
    totals.append((f"Frais de service ({tier})", format_htg(q.commission_cents)))
    totals.append((f"Transport ({q.billed_weight_lb} lb × {format_htg(q.transport_rate_cents)})", format_htg(q.transport_cents)))
    if q.handling_cents:
        totals.append(("Manutention", format_htg(q.handling_cents)))
    totals.append(("Livraison à domicile" if q.delivery_mode == "home" else "Retrait en boutique",
                   format_htg(q.delivery_cents)))
    if q.discount_cents:
        totals.append(("Remise", "-" + format_htg(q.discount_cents)))
    totals.append(("TOTAL À PAYER", format_htg(q.total_cents)))
    story.append(_totals(st, totals))
    story.append(Spacer(1, 6 * mm))
    story.append(Paragraph(
        f"Dont fonds clients (marchandises et droits reversés) : <b>{format_htg(q.client_funds_cents)}</b> — "
        f"Dont services MATUVU : <b>{format_htg(q.service_cents)}</b>.", st["small"]))
    story.append(Spacer(1, 3 * mm))
    story.append(Paragraph(
        "Le paiement intégral est requis avant l'achat. Le devis est établi au taux du jour et reste valable "
        "pendant la durée indiquée. Les droits de douane sont estimés et seront ajustés sur justificatif.", st["small"]))
    if q.notes:
        story += [Spacer(1, 3 * mm), Paragraph(f"<b>Notes :</b> {q.notes}", st["body"])]
    return _save(db, story, kind="quote", number=q.number, title=f"Devis {q.number}", client_id=client.id,
                 entity="quote", entity_id=q.id, user_id=user_id, is_demo=q.is_demo)


# --------------------------------------------------------------------------- invoice
def invoice_pdf(db: Session, order: Order, user_id: int | None) -> Document:
    st = _styles()
    client = order.client
    q = db.get(Quote, order.quote_id) if order.quote_id else None
    extra = f"<b>Commande :</b> {order.number}<br/><b>Statut :</b> {fr(order.status)}"
    story = _header(db, st, "FACTURE", f"FAC-{order.number}", datetime.now()) + [_client_block(st, client, extra),
                                                                               Spacer(1, 6 * mm)]
    rows = []
    if q:
        for ln in q.lines:
            rows.append([Paragraph(ln.description, st["body"]), ln.quantity, format_htg(ln.line_total_htg_cents)])
    else:
        rows.append([Paragraph(order.title, st["body"]), 1, format_htg(order.client_funds_cents)])
    story.append(_table(st, ["Désignation", "Qté", "Montant HTG"], rows, [120, 20, 40], money_cols=(2,)))
    story.append(Spacer(1, 5 * mm))
    totals = [("Fonds clients (marchandises, droits)", format_htg(order.client_funds_cents)),
              ("Services MATUVU", format_htg(order.service_cents)),
              ("Total", format_htg(order.total_cents)),
              ("Déjà payé", format_htg(order.paid_cents)),
              ("RESTE À PAYER", format_htg(order.total_cents - order.paid_cents))]
    story.append(_totals(st, totals))
    if q:
        story += [Spacer(1, 4 * mm), Paragraph(
            f"Détail des services : frais de service {format_htg(q.commission_cents)}, transport "
            f"{format_htg(q.transport_cents)} ({q.billed_weight_lb} lb), manutention {format_htg(q.handling_cents)}, "
            f"livraison {format_htg(q.delivery_cents)}, remise {format_htg(q.discount_cents)}.", st["small"])]
    payments = db.query(Payment).filter(Payment.order_id == order.id, Payment.status == "confirmed").all()
    if payments:
        story += [Spacer(1, 5 * mm), Paragraph("Paiements reçus", st["h2"]),
                  _table(st, ["N°", "Date", "Mode", "Référence", "Montant"],
                         [[p.number, f"{p.received_at:%d/%m/%Y}", fr(p.method), p.reference or "", format_htg(p.amount_cents)]
                          for p in payments], [35, 25, 25, 55, 40], money_cols=(4,))]
    return _save(db, story, kind="invoice", number=f"FAC-{order.number}", title=f"Facture {order.number}",
                 client_id=client.id, entity="order", entity_id=order.id, user_id=user_id, is_demo=order.is_demo)


# --------------------------------------------------------------------------- receipt
def receipt_pdf(db: Session, p: Payment, user_id: int | None) -> Document:
    st = _styles()
    order = db.get(Order, p.order_id) if p.order_id else None
    extra = f"<b>Mode :</b> {fr(p.method)}<br/><b>Référence :</b> {p.reference or '—'}"
    if p.is_simulated:
        extra += "<br/><font color='#B00020'><b>TRANSACTION SIMULÉE — SANS VALEUR</b></font>"
    story = _header(db, st, "REÇU", p.number, p.received_at) + [_client_block(st, p.client, extra), Spacer(1, 6 * mm)]
    rows = [["Montant reçu", format_htg(p.amount_cents)],
            ["dont fonds clients", format_htg(p.fund_part_cents)],
            ["dont services MATUVU", format_htg(p.revenue_part_cents)]]
    if order:
        rows.append([f"Solde restant commande {order.number}", format_htg(order.total_cents - order.paid_cents)])
    story.append(_table(st, ["Libellé", "Montant"], rows, [130, 50], money_cols=(1,)))
    story += [Spacer(1, 10 * mm), Paragraph("Signature et cachet : ____________________________", st["body"])]
    return _save(db, story, kind="receipt", number=p.number, title=f"Reçu {p.number}", client_id=p.client_id,
                 entity="payment", entity_id=p.id, user_id=user_id, is_demo=p.is_demo)


def sale_receipt_pdf(db: Session, sale: Sale, user_id: int | None) -> Document:
    st = _styles()
    story = _header(db, st, "TICKET DE VENTE", sale.number, sale.created_at)
    if sale.customer_name:
        story.append(Paragraph(f"Client : <b>{sale.customer_name}</b>", st["body"]))
        story.append(Spacer(1, 4 * mm))
    rows = [[ln.description, ln.quantity, format_htg(ln.unit_price_cents), format_htg(ln.unit_price_cents * ln.quantity)]
            for ln in sale.lines]
    story.append(_table(st, ["Article", "Qté", "Prix", "Total"], rows, [90, 15, 35, 40], money_cols=(2, 3)))
    story += [Spacer(1, 4 * mm), _totals(st, [("Mode de paiement", fr(sale.payment_method)), ("TOTAL", format_htg(sale.total_cents))])]
    return _save(db, story, kind="sale", number=sale.number, title=f"Vente {sale.number}", client_id=sale.client_id,
                 entity="sale", entity_id=sale.id, user_id=user_id, is_demo=sale.is_demo)


# --------------------------------------------------------------------------- delivery note
def delivery_note_pdf(db: Session, d: Delivery, user_id: int | None) -> Document:
    st = _styles()
    parcel = db.get(Parcel, d.parcel_id) if d.parcel_id else None
    extra = f"<b>Mode :</b> {'Livraison à domicile' if d.mode == 'home' else 'Retrait en boutique'}"
    if d.address:
        extra += f"<br/><b>Adresse :</b> {d.address}"
    if d.courier:
        extra += f"<br/><b>Livreur :</b> {d.courier}"
    story = _header(db, st, "BON DE REMISE", d.number, d.created_at) + [_client_block(st, d.client, extra),
                                                                         Spacer(1, 6 * mm)]
    rows = []
    if parcel:
        rows.append([parcel.code, Paragraph(parcel.description, st["body"]),
                     f"{(parcel.received_weight_lb_x100 or 0) / 100:.2f} lb", fr(parcel.condition)])
    story.append(_table(st, ["Colis", "Description", "Poids", "État"], rows or [["—", "—", "—", "—"]], [35, 95, 25, 25]))
    story += [Spacer(1, 8 * mm), Paragraph(
        f"Remis à : <b>{d.recipient_name or '____________________'}</b> — Pièce d'identité : "
        f"{d.recipient_id_doc or '____________'} — Date : "
        f"{d.delivered_at.strftime('%d/%m/%Y %H:%M') if d.delivered_at else '____/____/______'}", st["body"]),
              Spacer(1, 14 * mm),
              Paragraph("Signature du client : ______________________     Signature MATUVU : ______________________",
                        st["body"])]
    return _save(db, story, kind="delivery", number=d.number, title=f"Bon de remise {d.number}", client_id=d.client_id,
                 entity="delivery", entity_id=d.id, user_id=user_id, is_demo=d.is_demo)


# --------------------------------------------------------------------------- parcel label
def parcel_label_pdf(db: Session, parcel: Parcel, user_id: int | None) -> Document:
    st = _styles()
    body, semi, title = st["fonts"]
    barcode = code128.Code128(parcel.code, barHeight=18 * mm, barWidth=0.38 * mm, humanReadable=True)
    qr_widget = qr.QrCodeWidget(parcel.code)
    b = qr_widget.getBounds()
    size = 24 * mm
    drawing = Drawing(size, size, transform=[size / (b[2] - b[0]), 0, 0, size / (b[3] - b[1]), 0, 0])
    drawing.add(qr_widget)

    head = Paragraph("<font color='#793B4C'>MATUVU</font>", ParagraphStyle("l", fontName=title, fontSize=16))
    info = Paragraph(f"<b>{parcel.client.full_name}</b><br/>{parcel.client.code} · {parcel.client.phone or ''}<br/>"
                     f"Rayon : <b>{parcel.shelf or '—'}</b><br/>{parcel.description[:60]}",
                     ParagraphStyle("i", fontName=body, fontSize=8, leading=10))
    t = Table([[head, ""], [barcode, drawing], [info, ""]], colWidths=[95 * mm, 30 * mm])
    t.setStyle(TableStyle([("SPAN", (0, 0), (1, 0)), ("SPAN", (0, 2), (1, 2)), ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    return _save(db, [t], kind="label", number=parcel.code, title=f"Étiquette {parcel.code}", client_id=parcel.client_id,
                 entity="parcel", entity_id=parcel.id, user_id=user_id, is_demo=parcel.is_demo,
                 pagesize=landscape(A6))


# --------------------------------------------------------------------------- report
def report_pdf(db: Session, report: dict, user_id: int | None) -> Document:
    st = _styles()
    title = f"Rapport financier {report['start']} → {report['end']}"
    story = _header(db, st, "RAPPORT", f"{report['start']}_{report['end']}", datetime.now())
    story.append(Paragraph(title, st["h2"]))
    s = report["summary"]
    story.append(_table(st, ["Indicateur", "Montant"], [
        ["Chiffre d'affaires MATUVU", format_htg(s["revenue_cents"])],
        ["Dépenses", format_htg(s["expense_cents"])],
        ["Résultat", format_htg(s["result_cents"])],
        ["Fonds clients encaissés", format_htg(s["funds_in_cents"])],
        ["Fonds clients reversés / remboursés", format_htg(s["funds_out_cents"])],
        ["Solde des fonds clients (fin de période)", format_htg(s["funds_balance_cents"])],
    ], [120, 60], money_cols=(1,)))
    story.append(Paragraph("Recettes par catégorie", st["h2"]))
    story.append(_table(st, ["Catégorie", "Montant"], [[k, format_htg(v)] for k, v in report["revenue_by_category"].items()]
                        or [["—", "—"]], [120, 60], money_cols=(1,)))
    story.append(Paragraph("Dépenses par catégorie", st["h2"]))
    story.append(_table(st, ["Catégorie", "Montant"], [[k, format_htg(v)] for k, v in report["expense_by_category"].items()]
                        or [["—", "—"]], [120, 60], money_cols=(1,)))
    story.append(Paragraph("Activité", st["h2"]))
    a = report["activity"]
    story.append(_table(st, ["Indicateur", "Valeur"], [[k, str(v)] for k, v in a.items()], [120, 60], money_cols=(1,)))
    return _save(db, story, kind="report", number=f"RPT-{report['start']}-{report['end']}", title=title,
                 client_id=None, entity="report", entity_id=0, user_id=user_id, is_demo=False)


def render_drawing_check() -> bool:  # used by --check to verify the PDF engine
    d = Drawing(10, 10)
    return bool(renderPDF.drawToString(d))
