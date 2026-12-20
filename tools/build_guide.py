"""Convert docs/GUIDE_UTILISATEUR.md into docs/GUIDE_UTILISATEUR.pdf (ReportLab, brand fonts and colours).

Supports the Markdown subset used by the guide: # / ## / ### headings, paragraphs, "- " bullets,
"1. " numbered lists (with indented continuation lines), ``` code blocks, **bold** and `code`.
"""
from __future__ import annotations

import html
import re
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (ListFlowable, ListItem, PageBreak, Paragraph, Preformatted, SimpleDocTemplate, Spacer,
                                Table, TableStyle)

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.app.version import VERSION  # noqa: E402

FONTS = ROOT / "resources" / "fonts"
WINE, DARK, INK, GOLD, IVORY = (colors.HexColor(c) for c in ("#793B4C", "#592735", "#222222", "#C8A57A", "#FAF7F2"))


def register_fonts() -> None:
    for name, file in (("Inter", "Inter_400Regular.ttf"), ("Inter-SemiBold", "Inter_600SemiBold.ttf"),
                       ("Inter-Bold", "Inter_700Bold.ttf"), ("Jakarta", "PlusJakartaSans_800ExtraBold.ttf"),
                       ("Jakarta-Bold", "PlusJakartaSans_700Bold.ttf")):
        pdfmetrics.registerFont(TTFont(name, str(FONTS / file)))
    pdfmetrics.registerFontFamily("Inter", normal="Inter", bold="Inter-Bold", italic="Inter", boldItalic="Inter-Bold")


def styles() -> dict[str, ParagraphStyle]:
    base = ParagraphStyle("body", fontName="Inter", fontSize=10, leading=14.5, textColor=INK, alignment=TA_LEFT,
                          spaceAfter=5)
    return {
        "body": base,
        "title": ParagraphStyle("title", parent=base, fontName="Jakarta", fontSize=26, leading=31, textColor=WINE,
                                spaceAfter=8),
        "h2": ParagraphStyle("h2", parent=base, fontName="Jakarta", fontSize=15, leading=20, textColor=WINE,
                             spaceBefore=6, spaceAfter=8),
        "h3": ParagraphStyle("h3", parent=base, fontName="Jakarta-Bold", fontSize=11.5, leading=16, textColor=DARK,
                             spaceBefore=6, spaceAfter=4),
        "code": ParagraphStyle("code", fontName="Courier", fontSize=8.6, leading=11.2, textColor=INK),
        "toc": ParagraphStyle("toc", parent=base, fontSize=10.5, leading=17),
    }


def inline(text: str) -> str:
    t = html.escape(text, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"`([^`]+)`", r'<font face="Courier" color="#592735">\1</font>', t)
    return t


def code_block(lines: list[str], st) -> Table:
    pre = Preformatted("\n".join(lines), st["code"])
    t = Table([[pre]], colWidths=[170 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), IVORY), ("BOX", (0, 0), (-1, -1), 0.5, GOLD),
                           ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 6),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    return t


def parse(md: str, st) -> tuple[str, list, list[str]]:
    title = ""
    story: list = []
    toc: list[str] = []
    lines = md.splitlines()
    i = 0
    para: list[str] = []
    items: list[list[str]] = []
    kind = None

    def flush_para():
        nonlocal para
        if para:
            story.append(Paragraph(inline(" ".join(para)), st["body"]))
            para = []

    def make_list(entries, ordered):
        flow = []
        for text, sub in entries:
            content = [Paragraph(inline(" ".join(text)), st["body"])]
            if sub:
                content.append(make_list([([x], []) for x in sub], False))
            flow.append(ListItem(content, leftIndent=14))
        return ListFlowable(flow, bulletType="1" if ordered else "bullet", start="1" if ordered else "•",
                            bulletFontName="Inter-Bold", bulletColor=WINE, bulletFontSize=9, leftIndent=16,
                            spaceAfter=4)

    def flush_list():
        nonlocal items, kind
        if items:
            story.append(make_list(items, kind == "ol"))
            items, kind = [], None

    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            flush_para(); flush_list()
            block = []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                block.append(lines[i]); i += 1
            story.append(code_block(block, st)); story.append(Spacer(1, 6))
        elif line.startswith("# "):
            title = line[2:].strip()
        elif line.startswith("## "):
            flush_para(); flush_list()
            h = line[3:].strip()
            toc.append(h)
            if len(toc) > 1:
                story.append(PageBreak())
            story.append(Paragraph(inline(h), st["h2"]))
        elif line.startswith("### "):
            flush_para(); flush_list()
            story.append(Paragraph(inline(line[4:].strip()), st["h3"]))
        elif re.match(r"^\d+\. ", line):
            flush_para()
            if kind != "ol":
                flush_list(); kind = "ol"
            items.append(([re.sub(r"^\d+\. ", "", line)], []))
        elif line.startswith("- "):
            flush_para()
            if kind != "ul":
                flush_list(); kind = "ul"
            items.append(([line[2:]], []))
        elif re.match(r"^\s{2,}- ", line) and items:
            items[-1][1].append(line.strip()[2:])
        elif line.startswith("   ") and items and line.strip():
            items[-1][0].append(line.strip())
        elif not line.strip():
            flush_para()
            if items and not (i + 1 < len(lines) and re.match(r"^(\d+\. |- )", lines[i + 1])):
                flush_list()
        else:
            if items:
                flush_list()
            para.append(line.strip())
        i += 1
    flush_para(); flush_list()
    return title, story, toc


def on_page(canvas, doc):
    canvas.saveState()
    w, h = A4
    canvas.setFillColor(WINE)
    canvas.rect(0, h - 8 * mm, w, 8 * mm, fill=1, stroke=0)
    canvas.setFillColor(GOLD)
    canvas.rect(0, h - 9 * mm, w, 1 * mm, fill=1, stroke=0)
    canvas.setFont("Inter", 8)
    canvas.setFillColor(colors.HexColor("#6b6b6b"))
    canvas.drawString(20 * mm, 10 * mm, f"MATUVU {VERSION} — Guide d'utilisation")
    canvas.drawRightString(w - 20 * mm, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


def build(src: Path, out: Path) -> Path:
    register_fonts()
    st = styles()
    title, story, toc = parse(src.read_text(encoding="utf-8"), st)
    cover = [Spacer(1, 35 * mm), Paragraph("MATUVU", ParagraphStyle("brand", parent=st["title"], fontSize=40, leading=46)),
             Paragraph("Guide d'utilisation", st["title"]),
             Paragraph(f"Version {VERSION} — application locale pour Windows", st["body"]), Spacer(1, 12 * mm),
             Paragraph("Sommaire", st["h3"])]
    cover += [Paragraph(inline(h), st["toc"]) for h in toc]
    cover.append(PageBreak())
    doc = SimpleDocTemplate(str(out), pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=20 * mm,
                            bottomMargin=20 * mm, title=title, author="MATUVU", subject="Guide d'utilisation")
    doc.build(cover + story, onFirstPage=on_page, onLaterPages=on_page)
    return out


if __name__ == "__main__":
    out = build(ROOT / "docs" / "GUIDE_UTILISATEUR.md", ROOT / "docs" / "GUIDE_UTILISATEUR.pdf")
    print(f"OK {out}")
