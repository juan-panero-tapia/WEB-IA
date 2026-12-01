#!/usr/bin/env python3
"""Genera versiones PDF premium a partir de informes markdown."""

from __future__ import annotations

import datetime as dt
import html
import re
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parent.parent
REPORTS_DIR = ROOT / "cycling-data" / "@informes"
TODAY = dt.date.today().strftime("%d/%m/%Y")

JOBS = [
    (
        REPORTS_DIR / "informe-gran-fondo-durabilidad-2026-06-11.md",
        REPORTS_DIR / "informe-gran-fondo-durabilidad-2026-06-11-premium.pdf",
        "Informe Premium · Gran Fondo y Durabilidad",
    ),
    (
        REPORTS_DIR / "informe-ciclocross-2026-06-11.md",
        REPORTS_DIR / "informe-ciclocross-2026-06-11-premium.pdf",
        "Informe Premium · Ciclocross",
    ),
    (
        REPORTS_DIR / "informe-diagnostico-global-2026-06-11.md",
        REPORTS_DIR / "informe-diagnostico-global-2026-06-11-premium.pdf",
        "Informe Premium · Diagnóstico Global",
    ),
]

PALETTE = {
    "navy": colors.HexColor("#10233F"),
    "blue": colors.HexColor("#1F5EA8"),
    "orange": colors.HexColor("#D97706"),
    "gray": colors.HexColor("#5B6573"),
    "light": colors.HexColor("#F6F8FB"),
    "border": colors.HexColor("#D8E0EA"),
    "text": colors.HexColor("#223042"),
}


def sanitize(text: str) -> str:
    replacements = {
        "—": "-",
        "–": "-",
        "’": "'",
        "“": '"',
        "”": '"',
        "→": "->",
        "≥": ">=",
        "≤": "<=",
    }
    for src, dst in replacements.items():
        text = text.replace(src, dst)
    return text


def inline_markup(text: str) -> str:
    text = html.escape(sanitize(text))
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"`(.+?)`", r"<font name='Courier'>\1</font>", text)
    return text


def parse_table(lines: list[str]):
    rows = []
    for line in lines:
        cols = [sanitize(c.strip()) for c in line.split("|") if c.strip()]
        if cols:
            rows.append(cols)
    if len(rows) < 2:
        return [], []
    return rows[0], rows[2:]


def parse_report(md_path: Path):
    lines = [line.rstrip() for line in md_path.read_text(encoding="utf-8").splitlines()]
    title = md_path.stem
    metadata, summary_bullets, blocks = [], [], []
    i = 0
    current_section = None
    while i < len(lines):
        line = lines[i].strip()
        if not line or line == "---":
            i += 1
            continue
        if line.startswith("# "):
            title = sanitize(line[2:].strip())
            i += 1
            continue
        if line.startswith("**") and ":**" in line:
            m = re.match(r"\*\*(.+?):\*\*\s*(.+)", line)
            if m:
                metadata.append((sanitize(m.group(1)), sanitize(m.group(2))))
                i += 1
                continue
        if line.startswith("## "):
            current_section = sanitize(line[3:].strip())
            blocks.append(("h2", current_section))
            i += 1
            continue
        if line.startswith("### "):
            blocks.append(("h3", sanitize(line[4:].strip())))
            i += 1
            continue
        if line.startswith("|"):
            table_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                table_lines.append(lines[i].strip())
                i += 1
            headers, rows = parse_table(table_lines)
            if headers and rows:
                blocks.append(("table", (headers, rows)))
            continue
        if line.startswith("- "):
            bullet = sanitize(line[2:].strip())
            if current_section == "Resumen ejecutivo":
                summary_bullets.append(bullet)
            blocks.append(("bullet", bullet))
            i += 1
            continue
        if re.match(r"\d+\.\s+", line):
            blocks.append(("number", sanitize(line)))
            i += 1
            continue
        blocks.append(("p", sanitize(line.replace("> ", ""))))
        i += 1
    return {"title": title, "metadata": metadata, "summary": summary_bullets, "blocks": blocks}


def build_styles():
    base = getSampleStyleSheet()
    return {
        "cover_title": ParagraphStyle("cover_title", parent=base["Heading1"], fontName="Helvetica-Bold", fontSize=24, leading=28, textColor=PALETTE["navy"], alignment=TA_CENTER, spaceAfter=8),
        "cover_subtitle": ParagraphStyle("cover_subtitle", parent=base["BodyText"], fontName="Helvetica", fontSize=10, leading=13, textColor=PALETTE["gray"], alignment=TA_CENTER),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=15, leading=18, textColor=PALETTE["navy"], spaceBefore=10, spaceAfter=6),
        "h3": ParagraphStyle("h3", parent=base["Heading3"], fontName="Helvetica-Bold", fontSize=11, leading=14, textColor=PALETTE["blue"], spaceBefore=8, spaceAfter=4),
        "body": ParagraphStyle("body", parent=base["BodyText"], fontName="Helvetica", fontSize=9, leading=13, textColor=PALETTE["text"], alignment=TA_LEFT, spaceAfter=5),
        "bullet": ParagraphStyle("bullet", parent=base["BodyText"], fontName="Helvetica", fontSize=9, leading=13, textColor=PALETTE["text"], leftIndent=12, firstLineIndent=-8, spaceAfter=4),
        "meta": ParagraphStyle("meta", parent=base["BodyText"], fontName="Helvetica", fontSize=9, leading=11, textColor=PALETTE["text"], spaceAfter=0),
        "summary_title": ParagraphStyle("summary_title", parent=base["Heading3"], fontName="Helvetica-Bold", fontSize=12, leading=14, textColor=colors.white, alignment=TA_LEFT, spaceAfter=6),
        "summary_bullet": ParagraphStyle("summary_bullet", parent=base["BodyText"], fontName="Helvetica", fontSize=9, leading=12, textColor=colors.white, leftIndent=12, firstLineIndent=-8, spaceAfter=4),
    }


def draw_page(canvas, doc):
    canvas.saveState()
    width, height = A4
    canvas.setFillColor(PALETTE["navy"])
    canvas.rect(0, height - 1.3 * cm, width, 1.3 * cm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 9)
    canvas.drawString(1.7 * cm, height - 0.85 * cm, "Juan Cycling Platform · Informe Premium")
    canvas.setFillColor(PALETTE["gray"])
    canvas.setFont("Helvetica", 8)
    canvas.drawString(1.7 * cm, 0.9 * cm, f"Generado: {TODAY}")
    canvas.drawRightString(width - 1.7 * cm, 0.9 * cm, f"Pagina {canvas.getPageNumber()}")
    canvas.restoreState()


def summary_box(styles, bullets):
    content = [Paragraph("Resumen ejecutivo", styles["summary_title"])]
    for bullet in bullets[:6]:
        content.append(Paragraph(f"- {inline_markup(bullet)}", styles["summary_bullet"]))
    box = Table([[content]], colWidths=[16.8 * cm])
    box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), PALETTE["blue"]),
        ("BOX", (0, 0), (-1, -1), 0, colors.white),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 10),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
    ]))
    return box


def metadata_table(styles, metadata):
    rows = []
    for key, value in metadata:
        rows.append([
            Paragraph(f"<b>{inline_markup(key)}</b>", styles["meta"]),
            Paragraph(inline_markup(value), styles["meta"]),
        ])
    table = Table(rows, colWidths=[4.2 * cm, 12.6 * cm])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), PALETTE["light"]),
        ("BOX", (0, 0), (-1, -1), 0.6, PALETTE["border"]),
        ("INNERGRID", (0, 0), (-1, -1), 0.4, PALETTE["border"]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return table


def report_table(styles, headers, rows):
    data = [[Paragraph(f"<b>{inline_markup(h)}</b>", styles["meta"]) for h in headers]]
    for row in rows:
        padded = row + [""] * (len(headers) - len(row))
        data.append([Paragraph(inline_markup(cell), styles["meta"]) for cell in padded[:len(headers)]])
    col_width = 16.8 * cm / max(1, len(headers))
    table = Table(data, colWidths=[col_width] * len(headers), repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), PALETTE["navy"]),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BACKGROUND", (0, 1), (-1, -1), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PALETTE["light"]]),
        ("BOX", (0, 0), (-1, -1), 0.5, PALETTE["border"]),
        ("INNERGRID", (0, 0), (-1, -1), 0.35, PALETTE["border"]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return table


def build_story(report, premium_title):
    styles = build_styles()
    story = [
        Spacer(1, 1.5 * cm),
        Paragraph(inline_markup(premium_title), styles["cover_title"]),
        Paragraph(inline_markup(report["title"]), styles["cover_subtitle"]),
        Spacer(1, 0.35 * cm),
        HRFlowable(width="70%", thickness=2, color=PALETTE["orange"], hAlign="CENTER"),
        Spacer(1, 0.45 * cm),
    ]
    if report["metadata"]:
        story += [metadata_table(styles, report["metadata"]), Spacer(1, 0.45 * cm)]
    if report["summary"]:
        story.append(summary_box(styles, report["summary"]))
    story.append(PageBreak())
    for block_type, block_value in report["blocks"]:
        if block_type == "h2":
            story += [
                Paragraph(inline_markup(str(block_value)), styles["h2"]),
                HRFlowable(width="100%", thickness=0.7, color=PALETTE["border"]),
                Spacer(1, 0.1 * cm),
            ]
        elif block_type == "h3":
            story.append(Paragraph(inline_markup(str(block_value)), styles["h3"]))
        elif block_type == "p":
            story.append(Paragraph(inline_markup(str(block_value)), styles["body"]))
        elif block_type == "bullet":
            story.append(Paragraph(f"- {inline_markup(str(block_value))}", styles["bullet"]))
        elif block_type == "number":
            story.append(Paragraph(inline_markup(str(block_value)), styles["bullet"]))
        elif block_type == "table":
            headers, rows = block_value
            story.append(KeepTogether([report_table(styles, headers, rows), Spacer(1, 0.25 * cm)]))
    return story


def md_to_premium_pdf(md_path: Path, pdf_path: Path, premium_title: str):
    report = parse_report(md_path)
    doc = SimpleDocTemplate(
        str(pdf_path),
        pagesize=A4,
        leftMargin=1.7 * cm,
        rightMargin=1.5 * cm,
        topMargin=2.2 * cm,
        bottomMargin=1.7 * cm,
        title=report["title"],
        author="OpenCode",
    )
    doc.build(build_story(report, premium_title), onFirstPage=draw_page, onLaterPages=draw_page)
    print(f"PDF premium generado: {pdf_path}")


def main():
    for md_path, pdf_path, premium_title in JOBS:
        if not md_path.exists():
            raise FileNotFoundError(f"No existe el markdown: {md_path}")
        md_to_premium_pdf(md_path, pdf_path, premium_title)


if __name__ == "__main__":
    main()
