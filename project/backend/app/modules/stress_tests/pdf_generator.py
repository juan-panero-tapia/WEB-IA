"""
CPET PDF Report Generator.

Generates a premium PDF report from CPET analysis results.
Uses matplotlib for charts (Wassermann 3×3 + KPI dashboard) and ReportLab for PDF layout.
Everything is done in-memory (no temp files).
"""
from __future__ import annotations

import io
import math
import numpy as np

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import Normalize
from matplotlib.cm import ScalarMappable

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    Image, HRFlowable, PageBreak,
)
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER

# ---------------------------------------------------------------------------
# Colours
# ---------------------------------------------------------------------------
DARK  = "#1a1a2e"
MID   = "#16213e"
CV1   = "#2196F3"   # VT1 blue
CV2   = "#FF5722"   # VT2 orange
CVO2  = "#4CAF50"
CVco2 = "#9C27B0"
CVE   = "#00BCD4"
CHR   = "#F44336"
CPet  = "#FF9800"
CPco2 = "#795548"
CRQ   = "#607D8B"

NAVY   = colors.HexColor("#1a1a2e")
BLUE   = colors.HexColor("#0f3460")
ACC    = colors.HexColor("#e94560")
LGRAY  = colors.HexColor("#f4f6f9")
DGRAY  = colors.HexColor("#444444")
GREEN  = colors.HexColor("#2e7d32")
ORANGE = colors.HexColor("#e65100")
C_VT1c = colors.HexColor("#1565c0")
C_VT2c = colors.HexColor("#bf360c")
W_PAGE, H_PAGE = A4


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _s(**kw):
    return ParagraphStyle("_", **kw)


def _sec(title: str) -> list:
    return [
        HRFlowable(width="100%", thickness=2, color=ACC, spaceAfter=4),
        Paragraph(title, _s(fontSize=12, textColor=colors.white, fontName="Helvetica-Bold",
                             spaceAfter=2, leading=15)),
        Spacer(1, 0.1 * cm),
    ]


def _tbl(rows: list, widths=None, hdr_bg=NAVY) -> Table:
    if widths is None:
        ncol = len(rows[0])
        widths = [(W_PAGE - 3.6 * cm) / ncol] * ncol
    t = Table(rows, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND",    (0, 0), (-1, 0),  hdr_bg),
        ("TEXTCOLOR",     (0, 0), (-1, 0),  colors.white),
        ("FONTNAME",      (0, 0), (-1, 0),  "Helvetica-Bold"),
        ("FONTSIZE",      (0, 0), (-1, -1), 8.5),
        ("ROWBACKGROUNDS",(0, 1), (-1, -1), [colors.white, LGRAY]),
        ("GRID",          (0, 0), (-1, -1), 0.4, colors.HexColor("#cccccc")),
        ("VALIGN",        (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING",   (0, 0), (-1, -1), 5),
        ("RIGHTPADDING",  (0, 0), (-1, -1), 5),
        ("TOPPADDING",    (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def _nan(v) -> bool:
    if v is None:
        return True
    try:
        return math.isnan(float(v))
    except (TypeError, ValueError):
        return True


def _fW(w) -> str:
    return f"{w:.0f} W" if not _nan(w) else "—"


def _fHR(h) -> str:
    return f"{h:.0f} bpm" if not _nan(h) else "—"


# ---------------------------------------------------------------------------
# Matplotlib: Wassermann 3×3
# ---------------------------------------------------------------------------

def _build_wassermann(analysis: dict, athlete_name: str, test_date: str) -> bytes:
    sd = analysis.get("smooth_data", [])
    if not sd:
        return b""

    t_min  = [r["t_min"]   for r in sd]
    vo2    = [r.get("VO2_L") for r in sd]
    vco2   = [r.get("VCO2_L") for r in sd]
    vo2kg  = [r.get("VO2kg") for r in sd]
    rq     = [r.get("RQ")   for r in sd]
    vevo2  = [r.get("VE_VO2") for r in sd]
    vevco2 = [r.get("VE_VCO2") for r in sd]
    hr     = [r.get("HR")   for r in sd]
    ve     = [r.get("VE")   for r in sd]
    peto2  = [r.get("PetO2") for r in sd]
    petco2 = [r.get("PetCO2") for r in sd]
    grasa  = [max(r.get("Grasa") or 0, 0) for r in sd]
    cho    = [max(r.get("CHO") or 0, 0) for r in sd]

    vt1 = analysis.get("vt1", {})
    vt2 = analysis.get("vt2", {})
    vt1_t = (vt1.get("t_sec") or 0) / 60
    vt2_t = (vt2.get("t_sec") or 0) / 60
    nd1 = vt1.get("nadir_ve_vo2")
    nd2 = vt2.get("nadir_ve_vco2")

    mx = analysis.get("maximal", {})
    vo2max = mx.get("vo2max_kg")

    vs = analysis.get("vslope", {})
    scatter = vs.get("scatter", [])
    s1, i1 = vs.get("slope1"), vs.get("intercept1")
    s2, i2 = vs.get("slope2"), vs.get("intercept2")
    vslope_L = vs.get("vo2_L")

    t_arr = np.array([r["t_sec"] for r in sd], dtype=float)

    fig, axes = plt.subplots(3, 3, figsize=(18, 14))
    fig.patch.set_facecolor(DARK)
    fig.suptitle(
        f"Panel de Wassermann — {athlete_name}  |  {test_date}  |  CPET Breath-by-Breath",
        fontsize=15, color="white", fontweight="bold", y=0.99,
    )

    for ax in axes.flat:
        ax.set_facecolor(MID)
        for sp in ax.spines.values():
            sp.set_color("#444444")
        ax.tick_params(colors="lightgray", labelsize=8)
        ax.xaxis.label.set_color("lightgray")
        ax.yaxis.label.set_color("lightgray")

    def sty(ax, title, ylabel, xlabel="Tiempo (min)"):
        ax.set_title(title, fontsize=9, color="white", fontweight="bold", pad=4)
        ax.set_ylabel(ylabel, fontsize=8)
        ax.set_xlabel(xlabel, fontsize=8)
        ax.grid(True, alpha=0.2, color="#666666")

    def mark_vt(ax):
        ax.axvline(vt1_t, color=CV1, lw=1.6, ls="--", alpha=0.9, label="VT1")
        ax.axvline(vt2_t, color=CV2, lw=1.6, ls="--", alpha=0.9, label="VT2")
        ax.axvspan(vt1_t - 0.2, vt1_t + 0.2, alpha=0.10, color=CV1)
        ax.axvspan(vt2_t - 0.2, vt2_t + 0.2, alpha=0.10, color=CV2)

    def _arr(lst):
        return np.array([v if v is not None else float("nan") for v in lst], dtype=float)

    # ① VO2 + VCO2
    ax = axes[0, 0]
    ax.plot(t_min, _arr(vo2),  color=CVO2,  lw=1.8, label="VO₂ (L/min)")
    ax.plot(t_min, _arr(vco2), color=CVco2, lw=1.8, label="VCO₂ (L/min)")
    mark_vt(ax)
    ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    sty(ax, "① VO₂ y VCO₂ vs Tiempo", "L/min")

    # ② VE
    ax = axes[0, 1]
    ax.plot(t_min, _arr(ve), color=CVE, lw=1.8)
    mark_vt(ax)
    sty(ax, "② Ventilación (VE) vs Tiempo", "L/min")

    # ③ VE/VO2 y VE/VCO2
    ax = axes[0, 2]
    ax.plot(t_min, _arr(vevo2),  color=CPet,  lw=2.0, label="VE/VO₂")
    ax.plot(t_min, _arr(vevco2), color=CPco2, lw=2.0, label="VE/VCO₂")
    if nd1 is not None: ax.axhline(nd1, color=CPet,  lw=0.8, ls=":", alpha=0.6)
    if nd2 is not None: ax.axhline(nd2, color=CPco2, lw=0.8, ls=":", alpha=0.6)
    mark_vt(ax)
    ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    sty(ax, "③ VE/VO₂ y VE/VCO₂ (Detección umbrales)", "ratio")

    # ④ RER
    ax = axes[1, 0]
    ax.plot(t_min, _arr(rq), color=CRQ, lw=1.8)
    ax.axhline(1.00, color="#aaaaaa", lw=1, ls="--", label="RER=1.00")
    ax.axhline(1.10, color="#888888", lw=0.8, ls=":", label="RER=1.10")
    mark_vt(ax)
    ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    sty(ax, "④ RER vs Tiempo", "RER")

    # ⑤ VO2/kg
    ax = axes[1, 1]
    ax.plot(t_min, _arr(vo2kg), color=CVO2, lw=1.8)
    vt1_kg = vt1.get("VO2kg")
    vt2_kg = vt2.get("VO2kg")
    if not _nan(vt1_kg):
        ax.axhline(vt1_kg, color=CV1, lw=1, ls="--", alpha=0.7, label=f"VT1 {vt1_kg:.1f}")
    if not _nan(vt2_kg):
        ax.axhline(vt2_kg, color=CV2, lw=1, ls="--", alpha=0.7, label=f"VT2 {vt2_kg:.1f}")
    if not _nan(vo2max):
        ax.axhline(vo2max, color="gold", lw=1, ls="--", alpha=0.7, label=f"Max {vo2max:.1f}")
    mark_vt(ax)
    ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    sty(ax, "⑤ VO₂/kg vs Tiempo", "mL/kg/min")

    # ⑥ FC
    ax = axes[1, 2]
    ax.plot(t_min, _arr(hr), color=CHR, lw=1.8)
    vt1_hr = vt1.get("HR")
    vt2_hr = vt2.get("HR")
    if not _nan(vt1_hr):
        ax.axhline(vt1_hr, color=CV1, lw=1, ls="--", alpha=0.7, label=f"VT1 {vt1_hr:.0f}bpm")
    if not _nan(vt2_hr):
        ax.axhline(vt2_hr, color=CV2, lw=1, ls="--", alpha=0.7, label=f"VT2 {vt2_hr:.0f}bpm")
    mark_vt(ax)
    ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    sty(ax, "⑥ Frecuencia Cardiaca vs Tiempo", "bpm")

    # ⑦ PetO2 + PetCO2
    ax = axes[2, 0]
    ax.plot(t_min, _arr(peto2),  color=CPet,  lw=1.8, label="PetO₂")
    ax.plot(t_min, _arr(petco2), color=CPco2, lw=1.8, label="PetCO₂")
    mark_vt(ax)
    ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    sty(ax, "⑦ PetO₂ y PetCO₂ vs Tiempo", "mmHg")

    # ⑧ V-slope
    ax = axes[2, 1]
    if scatter:
        sc_x  = np.array([p["VO2_L"]  for p in scatter], dtype=float)
        sc_y  = np.array([p["VCO2_L"] for p in scatter], dtype=float)
        sc_t  = np.array([p["t_sec"]  for p in scatter], dtype=float)
        sc = ax.scatter(sc_x, sc_y, c=sc_t, cmap="plasma", s=8, alpha=0.7, zorder=3)
        plt.colorbar(sc, ax=ax, label="t (s)", pad=0.02)
        xmax = sc_x.max() if len(sc_x) > 0 else 5
        mid_idx = int(len(sc_x) * 0.35)
        end_idx = int(len(sc_x) * 0.65)
        if s1 is not None and i1 is not None and mid_idx > 3:
            xr1 = np.linspace(sc_x[0], sc_x[mid_idx - 1], 50)
            ax.plot(xr1, s1 * xr1 + i1 / 1000, color="#4CAF50", lw=1.5, ls="--",
                    label=f"slope₁={s1:.2f}")
        if s2 is not None and i2 is not None and end_idx > mid_idx:
            xr2 = np.linspace(sc_x[mid_idx], sc_x[end_idx - 1], 50)
            ax.plot(xr2, s2 * xr2 + i2 / 1000, color="#FF5722", lw=1.5, ls="--",
                    label=f"slope₂={s2:.2f}")
        if not _nan(vslope_L):
            ax.axvline(vslope_L, color="gold", lw=1.5, ls=":",
                       label=f"VT {vslope_L:.2f}L")
        ax.plot([0, xmax], [0, xmax], color="#666666", lw=0.8, ls=":", alpha=0.5)
        ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    sty(ax, "⑧ V-Slope (VCO₂ vs VO₂)", "VCO₂ (L/min)", "VO₂ (L/min)")

    # ⑨ Sustratos
    ax = axes[2, 2]
    has_fat = any(g > 0 for g in grasa)
    has_cho = any(c > 0 for c in cho)
    if has_fat:
        ax.fill_between(t_min, _arr(grasa), alpha=0.6, color="#8BC34A", label="Grasa (g/h)")
    if has_cho:
        ax.fill_between(t_min, _arr(cho),   alpha=0.6, color="#FFC107", label="CHO (g/h)")
    if has_fat or has_cho:
        mark_vt(ax)
        ax.legend(fontsize=7, facecolor="#333333", labelcolor="white", framealpha=0.8)
    else:
        ax.text(0.5, 0.5, "Sin datos de sustratos", ha="center", va="center",
                transform=ax.transAxes, color="lightgray", fontsize=9)
    sty(ax, "⑨ Sustratos energéticos", "g/h")

    plt.tight_layout(rect=[0, 0, 1, 0.97])
    buf = io.BytesIO()
    fig.savefig(buf, dpi=130, bbox_inches="tight", facecolor=DARK, format="png")
    plt.close(fig)
    buf.seek(0)
    return buf.read()


def _build_kpi_banner(analysis: dict, athlete_name: str, test_date: str) -> bytes:
    mx   = analysis.get("maximal", {})
    vt1  = analysis.get("vt1", {})
    vt2  = analysis.get("vt2", {})

    vo2max = mx.get("vo2max_kg")
    hrmax  = mx.get("hrmax")
    wmax   = mx.get("wmax")
    rqmax  = mx.get("rqmax")

    vt1_W  = vt1.get("W")
    vt1_HR = vt1.get("HR")
    vt1_t  = vt1.get("t_str", "—")
    vt2_W  = vt2.get("W")
    vt2_HR = vt2.get("HR")
    vt2_t  = vt2.get("t_str", "—")

    kpi_data = [
        ("VO₂max",  f"{vo2max:.1f}" if not _nan(vo2max) else "—", "mL/kg/min", "#4CAF50"),
        ("FC máx",  f"{hrmax:.0f}"  if not _nan(hrmax)  else "—", "bpm",       "#F44336"),
        ("W máx",   f"{wmax:.0f}"   if not _nan(wmax)   else "—", "W",         "#FF9800"),
        ("RER máx", f"{rqmax:.2f}"  if not _nan(rqmax)  else "—", "test ✓",    "#2196F3"),
        ("VT1",
         f"{vt1_W:.0f}W / {vt1_HR:.0f}bpm" if not _nan(vt1_W) and not _nan(vt1_HR) else "—",
         f"{vt1_t} min", CV1),
        ("VT2",
         f"{vt2_W:.0f}W / {vt2_HR:.0f}bpm" if not _nan(vt2_W) and not _nan(vt2_HR) else "—",
         f"{vt2_t} min", CV2),
    ]

    fig, ax = plt.subplots(1, 1, figsize=(18, 5))
    fig.patch.set_facecolor(DARK)
    ax.set_facecolor(DARK)
    ax.set_xlim(0, 18)
    ax.set_ylim(0, 5)
    ax.axis("off")

    card_w, card_h, pad = 2.8, 4.0, 0.1
    for i, (lbl, val, unit, col) in enumerate(kpi_data):
        x = i * (card_w + 0.1) + 0.3
        rect = plt.Rectangle((x, pad), card_w, card_h - 2 * pad,
                              facecolor="#0f3460", edgecolor=col, lw=2, zorder=2)
        ax.add_patch(rect)
        ax.text(x + card_w / 2, pad + 3.3, lbl,  ha="center", va="center",
                fontsize=10, color=col, fontweight="bold")
        ax.text(x + card_w / 2, pad + 1.9, val,  ha="center", va="center",
                fontsize=14, color="white", fontweight="bold")
        ax.text(x + card_w / 2, pad + 0.8, unit, ha="center", va="center",
                fontsize=8,  color="#aaaacc")

    ax.text(9.2, 4.7, f"{athlete_name} — CPET Máximo  |  {test_date}  |  Cicloergómetro",
            ha="center", va="center", fontsize=12, color="white", fontweight="bold")

    buf = io.BytesIO()
    fig.savefig(buf, dpi=130, bbox_inches="tight", facecolor=DARK, format="png")
    plt.close(fig)
    buf.seek(0)
    return buf.read()


# ---------------------------------------------------------------------------
# Page header / footer callback
# ---------------------------------------------------------------------------

def _make_on_page(athlete_name: str, test_date: str):
    def on_page(canvas, doc):
        canvas.saveState()
        pg = doc.page
        canvas.setFillColor(NAVY)
        canvas.rect(0, H_PAGE - 1.2 * cm, W_PAGE, 1.2 * cm, fill=1, stroke=0)
        canvas.setFillColor(ACC)
        canvas.rect(0, H_PAGE - 1.25 * cm, W_PAGE, 0.05 * cm, fill=1, stroke=0)
        canvas.setFont("Helvetica-Bold", 8.5)
        canvas.setFillColor(colors.white)
        canvas.drawString(1.8 * cm, H_PAGE - 0.8 * cm,
                          f"Informe CPET · {athlete_name} · {test_date}")
        canvas.setFont("Helvetica", 8)
        canvas.drawRightString(W_PAGE - 1.8 * cm, H_PAGE - 0.8 * cm, f"Pág. {pg}")
        canvas.setFillColor(LGRAY)
        canvas.rect(0, 0, W_PAGE, 0.9 * cm, fill=1, stroke=0)
        canvas.setFillColor(DGRAY)
        canvas.setFont("Helvetica", 7)
        canvas.drawCentredString(
            W_PAGE / 2, 0.32 * cm,
            "Juan Cycling Platform · Análisis ergoespirométrico CPET",
        )
        canvas.restoreState()
    return on_page


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def generate_pdf(
    analysis: dict,
    athlete_name: str = "Atleta",
    test_date: str = "",
    test_notes: str | None = None,
) -> bytes:
    """Generate full PDF report and return bytes."""

    mx   = analysis.get("maximal", {})
    vt1  = analysis.get("vt1", {})
    vt2  = analysis.get("vt2", {})
    vs   = analysis.get("vslope", {})
    zones = analysis.get("zones", [])
    qual  = analysis.get("quality", {})

    # Build matplotlib images
    wass_bytes = _build_wassermann(analysis, athlete_name, test_date)
    kpi_bytes  = _build_kpi_banner(analysis, athlete_name, test_date)

    wass_img = Image(io.BytesIO(wass_bytes), width=16.5 * cm, height=13.0 * cm) if wass_bytes else None
    kpi_img  = Image(io.BytesIO(kpi_bytes),  width=16.0 * cm, height=4.5 * cm)  if kpi_bytes  else None

    # ── Styles ────────────────────────────────────────────────────────────────
    st_h1   = _s(fontSize=20, textColor=colors.white, fontName="Helvetica-Bold",
                 alignment=TA_CENTER, spaceAfter=6, leading=24)
    st_sub  = _s(fontSize=11, textColor=colors.HexColor("#aaaacc"),
                 alignment=TA_CENTER, spaceAfter=3, leading=14)
    st_h2   = _s(fontSize=12, textColor=colors.white, fontName="Helvetica-Bold",
                 spaceAfter=2, leading=15)
    st_h3   = _s(fontSize=10, textColor=ACC, fontName="Helvetica-Bold",
                 spaceAfter=2, leading=13)
    st_body = _s(fontSize=9,  textColor=DGRAY, leading=13, spaceAfter=3)
    st_foot = _s(fontSize=7.5, textColor=colors.HexColor("#999999"),
                 alignment=TA_CENTER, leading=10)

    story = []

    # ── PORTADA ───────────────────────────────────────────────────────────────
    story.append(Spacer(1, 1.5 * cm))
    if kpi_img:
        story.append(kpi_img)
    story.append(Spacer(1, 0.8 * cm))
    story.append(Paragraph("INFORME DE PRUEBA DE ESFUERZO MÁXIMA", st_h1))
    story.append(Paragraph("Ergoespirometría en Cicloergómetro · Breath-by-Breath", st_sub))
    if test_notes:
        story.append(Paragraph(f"Notas: {test_notes}", st_sub))
    story.append(Spacer(1, 0.5 * cm))

    # Resumen ejecutivo
    vo2max    = mx.get("vo2max_kg")
    hrmax     = mx.get("hrmax")
    wmax      = mx.get("wmax")
    rqmax     = mx.get("rqmax")
    vt1_W     = vt1.get("W")
    vt1_HR    = vt1.get("HR")
    vt1_kg    = vt1.get("VO2kg")
    vt2_W     = vt2.get("W")
    vt2_HR    = vt2.get("HR")
    vt2_kg    = vt2.get("VO2kg")
    vt1_t     = vt1.get("t_str", "—")
    vt2_t     = vt2.get("t_str", "—")

    pct_vt1 = round(vt1_kg / vo2max * 100) if not _nan(vt1_kg) and not _nan(vo2max) and vo2max > 0 else None
    pct_vt2 = round(vt2_kg / vo2max * 100) if not _nan(vt2_kg) and not _nan(vo2max) and vo2max > 0 else None
    vo2_cat = "Élite/Sub-élite" if not _nan(vo2max) and vo2max >= 67 else \
              "Amateur avanzado" if not _nan(vo2max) and vo2max >= 58 else "Recreacional avanzado"

    exec_rows = [
        ["Test máximo", f"RERmax={rqmax:.2f} {'✓' if qual.get('max_test_confirmed') else '(submáximo)'}"
                        f" · FCmax={hrmax:.0f}bpm" if not _nan(hrmax) and not _nan(rqmax) else "—"],
        ["VO₂max",
         f"{vo2max:.1f} mL/kg/min — {vo2_cat}" if not _nan(vo2max) else "—"],
        ["VT1",
         f"{vt1_t} min · {_fW(vt1_W)} · {_fHR(vt1_HR)}" +
         (f" · {pct_vt1}% VO₂max" if pct_vt1 else "")],
        ["VT2",
         f"{vt2_t} min · {_fW(vt2_W)} · {_fHR(vt2_HR)}" +
         (f" · {pct_vt2}% VO₂max" if pct_vt2 else "")],
        ["Potencia máx",
         f"{_fW(wmax)}" + (f" · {float(wmax) / 70:.1f} W/kg (estimado)" if not _nan(wmax) else "")],
        ["Recomendación", "Elevar VT2 con intervalos de Z4 (umbral); base aeróbica VO₂max excelente"],
    ]
    t_ex = Table(exec_rows, colWidths=[4.5 * cm, 12 * cm])
    t_ex.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#e8eaf6")),
        ("BACKGROUND", (0, 0), (0, -1), BLUE),
        ("TEXTCOLOR",  (0, 0), (0, -1), colors.white),
        ("FONTNAME",   (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTSIZE",   (0, 0), (-1, -1), 8.5),
        ("GRID",       (0, 0), (-1, -1), 0.4, colors.HexColor("#cccccc")),
        ("VALIGN",     (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING",  (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING",   (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING",(0, 0), (-1, -1), 5),
    ]))
    story.append(t_ex)
    story.append(PageBreak())

    # ── PÁG 2: Máximos + Umbrales ─────────────────────────────────────────────
    story.extend(_sec("1. VALORES MÁXIMOS"))
    max_rows = [
        ["Parámetro", "Valor", "Nota"],
        ["VO₂max relativo",  f"{vo2max:.2f} mL/kg/min" if not _nan(vo2max) else "—", vo2_cat],
        ["VO₂max absoluto",
         f"{mx.get('vo2max_abs') / 1000:.2f} L/min" if not _nan(mx.get("vo2max_abs")) else "—", ""],
        ["FC máxima",        f"{hrmax:.0f} bpm" if not _nan(hrmax) else "—", ""],
        ["Potencia máxima",  f"{wmax:.0f} W"    if not _nan(wmax)  else "—", ""],
        ["RER máximo",       f"{rqmax:.2f}"     if not _nan(rqmax) else "—",
         "Test máximo confirmado ✓" if qual.get("max_test_confirmed") else "Submáximo"],
        ["VE máxima",
         f"{mx.get('vemax'):.1f} L/min" if not _nan(mx.get("vemax")) else "—", ""],
    ]
    story.append(_tbl(max_rows, widths=[5.5 * cm, 4 * cm, 7 * cm]))
    story.append(Spacer(1, 0.5 * cm))

    story.extend(_sec("2. UMBRALES VENTILATORIOS"))
    t_max = int(vt2.get("t_sec") or 0) + 120   # rough test duration
    umb_rows = [
        ["Parámetro",  "VT1 — Umbral Aeróbico", "VT2 — Umbral Anaeróbico"],
        ["Tiempo",     f"{vt1_t} min", f"{vt2_t} min"],
        ["Potencia",   _fW(vt1_W),     _fW(vt2_W)],
        ["FC",         _fHR(vt1_HR),   _fHR(vt2_HR)],
        ["VO₂/kg",     f"{vt1_kg:.1f} mL/kg/min" if not _nan(vt1_kg) else "—",
                       f"{vt2_kg:.1f} mL/kg/min" if not _nan(vt2_kg) else "—"],
        ["% VO₂max",   f"{pct_vt1}%" if pct_vt1 else "—",  f"{pct_vt2}%" if pct_vt2 else "—"],
        ["RER",        f"{vt1.get('RQ'):.3f}" if not _nan(vt1.get("RQ")) else "—",
                       f"{vt2.get('RQ'):.3f}" if not _nan(vt2.get("RQ")) else "—"],
        ["VE/VO₂",     f"{vt1.get('VE_VO2'):.1f}" if not _nan(vt1.get("VE_VO2")) else "—",
                       f"{vt2.get('VE_VO2'):.1f}" if not _nan(vt2.get("VE_VO2")) else "—"],
        ["VE/VCO₂",    f"{vt1.get('VE_VCO2'):.1f}" if not _nan(vt1.get("VE_VCO2")) else "—",
                       f"{vt2.get('VE_VCO2'):.1f}" if not _nan(vt2.get("VE_VCO2")) else "—"],
        ["PetO₂",      f"{vt1.get('PetO2'):.0f} mmHg" if not _nan(vt1.get("PetO2")) else "—",
                       f"{vt2.get('PetO2'):.0f} mmHg" if not _nan(vt2.get("PetO2")) else "—"],
        ["PetCO₂",     f"{vt1.get('PetCO2'):.0f} mmHg" if not _nan(vt1.get("PetCO2")) else "—",
                       f"{vt2.get('PetCO2'):.0f} mmHg" if not _nan(vt2.get("PetCO2")) else "—"],
    ]
    t_umb = Table(umb_rows, colWidths=[4.5 * cm, 6 * cm, 6 * cm], repeatRows=1)
    t_umb.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR",  (0, 0), (-1, 0), colors.white),
        ("FONTNAME",   (0, 0), (-1, 0), "Helvetica-Bold"),
        ("BACKGROUND", (1, 1), (1, -1), colors.HexColor("#e3f2fd")),
        ("BACKGROUND", (2, 1), (2, -1), colors.HexColor("#fbe9e7")),
        ("FONTSIZE",   (0, 0), (-1, -1), 8.5),
        ("GRID",       (0, 0), (-1, -1), 0.4, colors.HexColor("#cccccc")),
        ("VALIGN",     (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING",  (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING",   (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING",(0, 0), (-1, -1), 4),
    ]))
    story.append(t_umb)
    story.append(PageBreak())

    # ── PÁG 3: Zonas + Conclusiones ──────────────────────────────────────────
    story.extend(_sec("3. ZONAS DE ENTRENAMIENTO"))
    zone_colors_hex = [
        "#e3f2fd", "#c8e6c9", "#fff9c4", "#ffe0b2", "#ffcdd2", "#f3e5f5",
    ]
    zone_rows = [["Zona", "Nombre", "Potencia", "FC"]] + [
        [z["zone"], z["name"], z["watts"], z["bpm"]] for z in zones
    ]
    t_z = Table(zone_rows, colWidths=[1.5 * cm, 5.5 * cm, 4.5 * cm, 5 * cm], repeatRows=1)
    ts_z = TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR",  (0, 0), (-1, 0), colors.white),
        ("FONTNAME",   (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME",   (0, 1), (0, -1), "Helvetica-Bold"),
        ("FONTSIZE",   (0, 0), (-1, -1), 8.5),
        ("GRID",       (0, 0), (-1, -1), 0.4, colors.HexColor("#cccccc")),
        ("VALIGN",     (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING",  (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING",   (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING",(0, 0), (-1, -1), 5),
    ])
    for i, hx in enumerate(zone_colors_hex):
        ts_z.add("BACKGROUND", (0, i + 1), (-1, i + 1), colors.HexColor(hx))
    t_z.setStyle(ts_z)
    story.append(t_z)
    story.append(Spacer(1, 0.5 * cm))

    story.extend(_sec("4. CONCLUSIONES Y RECOMENDACIONES"))
    concl_items = [
        (f"VO₂max {vo2max:.1f if not _nan(vo2max) else '—'} mL/kg/min",
         f"Nivel {vo2_cat}. Indicador del techo aeróbico del atleta."),
        (f"VT2 al {pct_vt2}% VO₂max" if pct_vt2 else "VT2",
         "Analiza la capacidad de sostener intensidad en zona umbral."),
        ("Prioridad 1 — Umbral (Z4)",
         f"Intervalos 8–20 min en zona Z4 ({zones[3]['watts'] if len(zones) > 3 else '—'}). "
         "Objetivo: elevar potencia en VT2."),
        ("Prioridad 2 — Base aeróbica (Z2)",
         f"Volumen a {zones[1]['watts'] if len(zones) > 1 else '—'}. "
         "Potencia el metabolismo lipídico y desplaza VT1/VT2 hacia arriba."),
        ("Test de seguimiento",
         "Repetir CPET en 4–6 meses para cuantificar adaptaciones y ajustar zonas."),
    ]
    for title, body in concl_items:
        story.append(Paragraph(f"<b>{title}:</b> {body}", st_body))
        story.append(Spacer(1, 0.1 * cm))
    story.append(PageBreak())

    # ── PÁG 4: Wassermann ────────────────────────────────────────────────────
    story.extend(_sec("5. PANEL DE GRÁFICAS — WASSERMANN 3×3"))
    story.append(Paragraph(
        "Datos breath-by-breath suavizados (ventana 30 s, Savitzky-Golay). "
        "Azul discontinuo = VT1 · Naranja discontinuo = VT2.",
        _s(fontSize=8, textColor=DGRAY, leading=11),
    ))
    story.append(Spacer(1, 0.3 * cm))
    if wass_img:
        story.append(wass_img)
    story.append(Spacer(1, 0.5 * cm))
    story.append(Paragraph(
        "<i>Informe generado por Juan Cycling Platform · "
        "Análisis algorítmico VT1/VT2 por método ventilatorio (Wassermann) y V-slope (Beaver 1986).</i>",
        st_foot,
    ))

    # ── Build PDF ─────────────────────────────────────────────────────────────
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=1.8 * cm,
        rightMargin=1.8 * cm,
        topMargin=1.5 * cm,
        bottomMargin=1.2 * cm,
    )
    on_page = _make_on_page(athlete_name, test_date)
    doc.build(story, onFirstPage=on_page, onLaterPages=on_page)
    buf.seek(0)
    return buf.read()
