"""
Comparison Report — Sesiones de alto volumen (filtradas por umbral kJ).

Genera un PDF con:
  - Resumen ejecutivo de la sesion mas reciente
  - Tarjetas de metricas clave (NP, IF, HR, EF, Cadencia, kJ, TSS, Temp)
  - Radar chart: sesion reciente vs media historica
  - Barras comparativas (8 metricas x N sesiones)
  - Tabla de comparacion completa con fila de medias
  - Analisis tecnico cualitativo (potencia, EF, FC, cadencia)
  - Recomendaciones post-sesion

Endpoint: GET /reports/training/comparison?date=YYYY-MM-DD&kj_min=1700&ftp=210
"""
from __future__ import annotations

import io
import logging
from datetime import date, datetime

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from fpdf import FPDF
from sqlalchemy import select, and_, cast, Float
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.integrations.models import ActivityRecord
from app.modules.reports.utils import (
    C_PRIMARY, C_RED, C_TEXT, C_MUTED, C_BG, C_BORDER, C_WHITE,
    C_AMBER, C_GREEN, C_TEAL,
    HEX_PRIMARY, HEX_RED, HEX_AMBER, HEX_GREEN, HEX_TEAL, HEX_MUTED,
    ReportPDF, apply_chart_style, fig_to_bytes, safe,
)

logger = logging.getLogger(__name__)

# ── paleta complementaria ────────────────────────────────────────────
_DARK_BG  = "#16213e"
_CARD_BG  = "#1a1a2e"
_ACCENT   = "#e94560"
_GOLD     = "#f5a623"
_BLUE2    = "#2d4a8a"
_LIGHT_BG = "#f8f9fa"


def _fmt_time(seconds: int | None) -> str:
    if not seconds:
        return "-"
    h = int(seconds) // 3600
    m = (int(seconds) % 3600) // 60
    return f"{h}h {m:02d}'"


def _v(val, decimals: int = 1, default: str = "-") -> str:
    if val is None:
        return default
    try:
        return f"{float(val):.{decimals}f}"
    except (TypeError, ValueError):
        return default


# ── helpers matplotlib ───────────────────────────────────────────────

def _radar_chart(today: dict, others: list[dict]) -> bytes:
    """Radar: sesion de hoy vs media de las demas."""
    categories = ["NP (W)", "IF", "EF", "Cadencia", "HR", "kJ/100"]

    def _norm(val, minv, maxv):
        return (val - minv) / (maxv - minv) if maxv > minv else 0.5

    avg_others = {
        "np":  float(np.mean([r["np"]  for r in others if r["np"]  is not None])),
        "if_": float(np.mean([r["if_"] for r in others if r["if_"] is not None])),
        "ef":  float(np.mean([r["ef"]  for r in others if r["ef"]  is not None])),
        "cad": float(np.mean([r["cad"] for r in others if r["cad"] is not None])),
        "hr":  float(np.mean([r["hr"]  for r in others if r["hr"]  is not None])),
        "kj":  float(np.mean([r["kj"]  for r in others if r["kj"]  is not None])) / 100,
    }

    t_np  = float(today["np"]  or 0)
    t_if  = float(today["if_"] or 0) * 200
    t_ef  = float(today["ef"]  or 0) * 100
    t_cad = float(today["cad"] or 0)
    t_hr  = float(today["hr"]  or 0)
    t_kj  = float(today["kj"]  or 0) / 100

    a_np  = avg_others["np"]
    a_if  = avg_others["if_"] * 200
    a_ef  = avg_others["ef"]  * 100
    a_cad = avg_others["cad"]
    a_hr  = avg_others["hr"]
    a_kj  = avg_others["kj"]

    vals_t = [t_np, t_if, t_ef, t_cad, t_hr, t_kj]
    vals_a = [a_np, a_if, a_ef, a_cad, a_hr, a_kj]

    minv = [min(t, a) * 0.90 for t, a in zip(vals_t, vals_a)]
    maxv = [max(t, a) * 1.08 for t, a in zip(vals_t, vals_a)]

    vt = [_norm(v, minv[i], maxv[i]) for i, v in enumerate(vals_t)]
    va = [_norm(v, minv[i], maxv[i]) for i, v in enumerate(vals_a)]

    N = len(categories)
    angles = [n / float(N) * 2 * np.pi for n in range(N)]
    angles += angles[:1]
    vt += vt[:1]
    va += va[:1]

    fig, ax = plt.subplots(figsize=(4.8, 4.8), subplot_kw=dict(polar=True))
    ax.set_facecolor(_CARD_BG)
    fig.patch.set_facecolor(_CARD_BG)

    ax.plot(angles, vt, "o-", lw=2.2, color=_ACCENT, label="Hoy")
    ax.fill(angles, vt, alpha=0.22, color=_ACCENT)
    ax.plot(angles, va, "s--", lw=1.6, color=_GOLD, label="Media")
    ax.fill(angles, va, alpha=0.12, color=_GOLD)

    ax.set_xticks(angles[:-1])
    ax.set_xticklabels(categories, size=8, color="white")
    ax.set_yticks([0.25, 0.5, 0.75, 1.0])
    ax.set_yticklabels([], size=0)
    ax.grid(color="#333355", lw=0.7)
    ax.spines["polar"].set_color("#333355")

    leg = ax.legend(loc="upper right", bbox_to_anchor=(1.35, 1.15),
                    fontsize=8, framealpha=0.3, labelcolor="white")
    leg.get_frame().set_facecolor(_CARD_BG)

    plt.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150, bbox_inches="tight", facecolor=_CARD_BG)
    buf.seek(0)
    plt.close(fig)
    return buf.read()


def _bars_chart(rides: list[dict]) -> bytes:
    """8 paneles de barras, una por metrica."""
    labels = [r["label"] for r in rides]
    bar_colors = [_ACCENT if r["hoy"] else _BLUE2 for r in rides]

    metrics = [
        ("NP (W)",       [float(r["np"]  or 0) for r in rides]),
        ("IF",           [float(r["if_"] or 0) for r in rides]),
        ("HR (bpm)",     [float(r["hr"]  or 0) for r in rides]),
        ("EF",           [float(r["ef"]  or 0) for r in rides]),
        ("Cadencia rpm", [float(r["cad"] or 0) for r in rides]),
        ("kJ",           [float(r["kj"]  or 0) for r in rides]),
        ("TSS",          [float(r["tss"] or 0) for r in rides]),
        ("Temp degC",    [float(r["temp"] or 0) for r in rides]),
    ]

    fig, axes = plt.subplots(2, 4, figsize=(16, 6.5))
    fig.patch.set_facecolor(_CARD_BG)

    for idx, (title, vals) in enumerate(metrics):
        ax = axes[idx // 4][idx % 4]
        ax.set_facecolor(_DARK_BG)
        bars = ax.bar(range(len(labels)), vals, color=bar_colors, width=0.7)

        media = float(np.mean(vals)) if vals else 0
        ax.axhline(media, color=_GOLD, lw=1.1, ls="--", alpha=0.85)

        vmin = min(vals) if vals else 0
        vmax = max(vals) if vals else 1
        span = (vmax - vmin) or 1

        for i, (bar, val) in enumerate(zip(bars, vals)):
            fw = "bold" if rides[i]["hoy"] else "normal"
            ax.text(
                bar.get_x() + bar.get_width() / 2,
                bar.get_height() + span * 0.02,
                f"{val:.1f}",
                ha="center", va="bottom", fontsize=6.5, color="white", fontweight=fw,
            )

        ax.set_title(title, color="white", fontsize=9, fontweight="bold", pad=5)
        ax.set_xticks(range(len(labels)))
        ax.set_xticklabels(
            [r["label"].replace(" HOY", "") for r in rides],
            rotation=35, ha="right", fontsize=6.5, color="#aaaaaa",
        )
        ax.tick_params(axis="y", labelcolor="#aaaaaa", labelsize=6.5)
        for sp in ["top", "right"]:
            ax.spines[sp].set_visible(False)
        for sp in ["bottom", "left"]:
            ax.spines[sp].set_color("#333355")
        ax.set_ylim(vmin * 0.90, vmax * 1.14)

    plt.tight_layout(pad=1.4)
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150, bbox_inches="tight", facecolor=_CARD_BG)
    buf.seek(0)
    plt.close(fig)
    return buf.read()


def _trend_chart(rides: list[dict]) -> bytes:
    """Evolucion temporal NP+HR / IF+EF."""
    rides_asc = list(reversed(rides))
    x = list(range(len(rides_asc)))
    x_labels = [r["label"] for r in rides_asc]
    hoy_idx = next((i for i, r in enumerate(rides_asc) if r["hoy"]), len(rides_asc) - 1)

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(14, 5), sharex=True)
    fig.patch.set_facecolor(_CARD_BG)

    for ax in (ax1, ax2):
        ax.set_facecolor(_DARK_BG)
        for sp in ["top", "right"]:
            ax.spines[sp].set_visible(False)
        for sp in ["bottom", "left"]:
            ax.spines[sp].set_color("#333355")
        ax.grid(axis="y", color="#2a2a4a", lw=0.6)

    # NP + HR
    np_vals = [float(r["np"] or 0) for r in rides_asc]
    hr_vals = [float(r["hr"] or 0) for r in rides_asc]
    ax1.plot(x, np_vals, "o-", color=_ACCENT, lw=2, ms=6, label="NP (W)")
    ax1.plot(x, hr_vals, "s--", color=_GOLD,  lw=1.6, ms=5, label="HR (bpm)")
    ax1.axvline(hoy_idx, color="white", lw=0.7, ls=":", alpha=0.5)
    ax1.tick_params(axis="y", labelcolor="#aaaaaa", labelsize=7)
    ax1.set_ylabel("W / bpm", color="white", fontsize=8)
    leg1 = ax1.legend(loc="upper left", fontsize=7, framealpha=0.2, labelcolor="white")
    leg1.get_frame().set_facecolor(_CARD_BG)
    ax1.set_title("Evolucion: NP, HR, IF y EF", color="white", fontsize=10, fontweight="bold")

    # IF + EF
    if_vals = [float(r["if_"] or 0) for r in rides_asc]
    ef_vals = [float(r["ef"]  or 0) for r in rides_asc]
    ax2_r = ax2.twinx()
    ax2.plot(x, if_vals, "o-", color="#5b9bd5", lw=2, ms=6, label="IF")
    ax2_r.plot(x, ef_vals, "s--", color="#70e0a0", lw=1.6, ms=5, label="EF")
    ax2.axvline(hoy_idx, color="white", lw=0.7, ls=":", alpha=0.5)
    ax2.set_ylabel("IF",  color="#5b9bd5",  fontsize=8)
    ax2_r.set_ylabel("EF", color="#70e0a0", fontsize=8)
    ax2.tick_params(axis="y", labelcolor="#aaaaaa", labelsize=7)
    ax2_r.tick_params(axis="y", labelcolor="#aaaaaa", labelsize=7)
    ax2_r.set_facecolor("none")
    ax2_r.grid(False)
    for sp in ["top"]:
        ax2_r.spines[sp].set_visible(False)
    ax2_r.spines["right"].set_color("#333355")
    ax2.set_xticks(x)
    ax2.set_xticklabels(x_labels, rotation=20, ha="right", fontsize=7, color="#aaaaaa")
    h1, l1 = ax2.get_legend_handles_labels()
    h2, l2 = ax2_r.get_legend_handles_labels()
    leg2 = ax2.legend(h1 + h2, l1 + l2, loc="upper left", fontsize=7, framealpha=0.2, labelcolor="white")
    leg2.get_frame().set_facecolor(_CARD_BG)

    plt.tight_layout(pad=1.2)
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150, bbox_inches="tight", facecolor=_CARD_BG)
    buf.seek(0)
    plt.close(fig)
    return buf.read()


# ── PDF builder ──────────────────────────────────────────────────────

class _PDF(FPDF):
    def __init__(self, athlete_name: str):
        super().__init__(orientation="P", unit="mm", format="A4")
        self._athlete = safe(athlete_name)
        self.set_margins(15, 18, 15)
        self.set_auto_page_break(auto=True, margin=14)

    def header(self):
        # dark band
        self.set_fill_color(26, 26, 46)
        self.rect(0, 0, 210, 14, style="F")
        self.set_xy(15, 3)
        self.set_font("Helvetica", "B", 9)
        self.set_text_color(255, 255, 255)
        self.cell(130, 8, safe(f"{self._athlete}  —  Comparacion sesiones alto volumen"), ln=False)
        self.set_font("Helvetica", "", 7)
        self.set_text_color(170, 170, 170)
        self.cell(0, 8, safe(datetime.now().strftime("%d/%m/%Y %H:%M")), align="R", ln=True)
        # accent line
        self.set_fill_color(233, 69, 96)
        self.rect(0, 14, 210, 0.8, style="F")
        self.ln(3)

    def footer(self):
        self.set_y(-10)
        self.set_fill_color(22, 33, 62)
        self.rect(0, self.get_y() - 1, 210, 12, style="F")
        self.set_font("Helvetica", "", 7)
        self.set_text_color(120, 120, 150)
        self.cell(0, 6, safe(f"Cycling Platform  |  pag. {self.page_no()}"), align="C")

    # ── helpers de layout ────────────────────────────────────────────

    def section_title(self, txt: str):
        self.ln(3)
        self.set_fill_color(233, 69, 96)
        self.rect(15, self.get_y(), 3, 6, style="F")
        self.set_xy(20, self.get_y())
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(233, 69, 96)
        self.cell(0, 6, safe(txt), ln=True)
        self.ln(2)

    def metric_card(self, label: str, value: str, delta: str = "", col: tuple = (30, 64, 175)):
        x, y = self.get_x(), self.get_y()
        w, h = 42, 18
        self.set_fill_color(241, 245, 249)
        self.rect(x, y, w, h, style="F")
        self.set_xy(x + 2, y + 2)
        self.set_font("Helvetica", "", 7)
        self.set_text_color(*C_MUTED)
        self.cell(w - 4, 4, safe(label), ln=True)
        self.set_xy(x + 2, y + 6)
        self.set_font("Helvetica", "B", 13)
        self.set_text_color(*col)
        self.cell(w - 4, 7, safe(value), ln=True)
        if delta:
            self.set_xy(x + 2, y + 13)
            self.set_font("Helvetica", "", 6.5)
            self.set_text_color(*C_MUTED)
            self.cell(w - 4, 4, safe(delta), ln=False)
        self.set_xy(x + w + 2, y)

    def _table_header(self, cols: list[tuple[str, float]]):
        self.set_fill_color(*C_PRIMARY)
        self.set_text_color(255, 255, 255)
        self.set_font("Helvetica", "B", 7.5)
        for label, w in cols:
            self.cell(w, 6, safe(label), border=0, align="C", fill=True)
        self.ln()

    def _table_row(self, cells: list[tuple[str, float]], fill: bool = False, bold: bool = False,
                   text_color: tuple = C_TEXT):
        self.set_fill_color(248, 249, 250) if fill else self.set_fill_color(255, 255, 255)
        self.set_text_color(*text_color)
        self.set_font("Helvetica", "B" if bold else "", 7.5)
        for txt, w in cells:
            self.cell(w, 5.5, safe(txt), border=0, align="C", fill=True)
        self.ln()


# ── main async entry point ───────────────────────────────────────────

async def load_data(
    db: AsyncSession,
    user_id: int,
    target_date: str,
    kj_min: int = 1700,
    n_rides: int = 8,
) -> tuple[dict | None, list[dict]]:
    """
    Carga la actividad de target_date y las n_rides - 1 sesiones anteriores
    con kJ >= kj_min del mismo usuario.

    Devuelve (today_dict, all_rides_list) donde all_rides_list incluye today.
    Si no hay actividad en target_date devuelve (None, rides_list).
    """
    target = date.fromisoformat(target_date)

    stmt = (
        select(ActivityRecord)
        .where(
            and_(
                ActivityRecord.user_id == user_id,
                ActivityRecord.date.between(date(2020, 1, 1), target),
                ActivityRecord.kilojoules >= kj_min,
            )
        )
        .order_by(ActivityRecord.date.desc())
        .limit(n_rides)
    )
    result = await db.execute(stmt)
    records = result.scalars().all()

    def _to_dict(rec: ActivityRecord, is_today: bool) -> dict:
        rd = rec.raw_data or {}
        d = rec.date
        label_date = d.strftime("%d-%b-%y").replace(
            "Jan","Ene").replace("Feb","Feb").replace("Mar","Mar").replace(
            "Apr","Abr").replace("May","May").replace("Jun","Jun").replace(
            "Jul","Jul").replace("Aug","Ago").replace("Sep","Sep").replace(
            "Oct","Oct").replace("Nov","Nov").replace("Dec","Dic")

        def _f(v):
            try:
                return float(v) if v is not None else None
            except (TypeError, ValueError):
                return None

        return {
            "id":    rec.id,
            "name":  rec.name or "Entreno",
            "date":  d.isoformat(),
            "label": f"{label_date} HOY" if is_today else label_date,
            "hoy":   is_today,
            "dur_s": rec.moving_time_seconds,
            "km":    _f(rec.distance_meters) and round(float(rec.distance_meters) / 1000, 1),
            "np":    _f(rec.normalized_power_watts) and round(float(rec.normalized_power_watts), 0),
            "if_":   _f(rec.intensity_factor),
            "hr":    _f(rec.avg_heart_rate) and round(float(rec.avg_heart_rate), 0),
            "ef":    _f(rec.efficiency_factor),
            "kj":    _f(rec.kilojoules) and round(float(rec.kilojoules), 0),
            "tss":   _f(rec.training_load) and round(float(rec.training_load), 0),
            "cad":   _f(rd.get("average_cadence")) and round(float(rd.get("average_cadence", 0)), 1),
            "temp":  _f(rd.get("average_temp")) and round(float(rd.get("average_temp", 0)), 1),
            "elev":  _f(rd.get("total_elevation_gain")) and round(float(rd.get("total_elevation_gain", 0)), 0),
        }

    rides = [_to_dict(r, r.date == target) for r in records]
    today = next((r for r in rides if r["hoy"]), None)
    return today, rides


def generate(
    athlete_name: str,
    today: dict,
    rides: list[dict],
    ftp: int = 210,
    kj_min: int = 1700,
) -> bytes:
    """
    Genera el PDF de comparacion y devuelve bytes.
    today puede ser None si no hay actividad en esa fecha (genera aviso).
    """
    pdf = _PDF(athlete_name)
    pdf.add_page()

    others = [r for r in rides if not r.get("hoy")]
    n = len(rides)

    # ── portada/titulo ───────────────────────────────────────────────
    target_name = today["name"] if today else "Sin actividad"
    target_date_str = today["date"] if today else "—"
    pdf.set_font("Helvetica", "B", 17)
    pdf.set_text_color(*C_PRIMARY)
    pdf.cell(0, 9, safe("ANALISIS COMPARATIVO — SESIONES ALTO VOLUMEN"), ln=True, align="C")
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(*C_MUTED)
    pdf.cell(0, 6, safe(f"{target_name}  |  {target_date_str}  |  Umbral: {kj_min}+ kJ  |  {n} sesiones"), ln=True, align="C")
    pdf.ln(2)
    pdf.set_fill_color(*C_RED)
    pdf.rect(15, pdf.get_y(), 180, 0.6, style="F")
    pdf.ln(4)

    if not today:
        pdf.set_font("Helvetica", "B", 11)
        pdf.set_text_color(*C_RED)
        pdf.cell(0, 8, safe("No se encontro actividad con >= {} kJ en la fecha indicada.".format(kj_min)), ln=True)
        buf = io.BytesIO()
        pdf.output(buf)
        return buf.getvalue()

    # ── resumen ejecutivo ────────────────────────────────────────────
    pdf.section_title("RESUMEN EJECUTIVO")

    avg_np  = float(np.mean([float(r["np"])  for r in others if r["np"]  is not None])) if others else 0
    avg_hr  = float(np.mean([float(r["hr"])  for r in others if r["hr"]  is not None])) if others else 0
    avg_ef  = float(np.mean([float(r["ef"])  for r in others if r["ef"]  is not None])) if others else 0
    avg_kj  = float(np.mean([float(r["kj"])  for r in others if r["kj"]  is not None])) if others else 0
    avg_if  = float(np.mean([float(r["if_"]) for r in others if r["if_"] is not None])) if others else 0

    t_np  = float(today["np"]  or 0)
    t_hr  = float(today["hr"]  or 0)
    t_ef  = float(today["ef"]  or 0)
    t_kj  = float(today["kj"]  or 0)
    t_if  = float(today["if_"] or 0)
    t_dur = today["dur_s"] or 0
    t_km  = today["km"] or 0
    t_tss = today["tss"] or 0
    t_cad = today["cad"] or 0
    t_temp = today["temp"] or 0

    d_np = t_np - avg_np
    d_hr = t_hr - avg_hr
    d_ef = t_ef - avg_ef

    exec_rows = [
        ("Sesion",          f"{safe(today['name'])}  {_fmt_time(t_dur)}  {t_km:.1f} km  {int(today['elev'] or 0)} m D+"),
        ("Carga",           f"TSS {int(t_tss)}  |  {int(t_kj)} kJ  |  IF {t_if:.3f}"),
        ("Hallazgo clave",  f"NP {int(t_np)}W ({d_np:+.0f}W vs media)  |  EF {t_ef:.4f} ({d_ef:+.4f} vs media)"),
        ("Riesgo",          f"FC {int(t_hr)} bpm ({d_hr:+.0f} vs media)  |  Cad {t_cad:.1f} rpm  |  Temp {t_temp:.1f}C"),
        ("Accion inmediata","Recuperacion Z1 24-48h  |  Hidratacion  |  Controlar cadencia siguiente sesion"),
    ]

    col_w1, col_w2 = 38, 142
    for i, (k, v) in enumerate(exec_rows):
        fill_bg = (22, 33, 62) if i == 0 else ((248, 249, 250) if i % 2 == 0 else (255, 255, 255))
        txt_col = (255, 255, 255) if i == 0 else C_TEXT
        pdf.set_fill_color(*fill_bg)
        pdf.set_text_color(*txt_col)
        pdf.set_font("Helvetica", "B", 8)
        pdf.cell(col_w1, 6, safe(k), fill=True, align="L", border=0)
        pdf.set_font("Helvetica", "", 8)
        pdf.cell(col_w2, 6, safe(v), fill=True, align="L", border=0, ln=True)
    pdf.ln(3)

    # ── tarjetas metricas ────────────────────────────────────────────
    pdf.section_title("METRICAS SESION HOY")
    metrics_row1 = [
        ("NP (W)",  f"{int(t_np)}W",        f"{d_np:+.0f}W vs media",   C_PRIMARY),
        ("IF",      f"{t_if:.3f}",           f"{t_if - avg_if:+.3f}",    C_TEAL),
        ("FC media",f"{int(t_hr)} bpm",      f"{d_hr:+.0f} vs media",    C_RED),
        ("EF",      f"{t_ef:.4f}",           f"{d_ef:+.4f} vs media",    (5, 150, 105)),
    ]
    metrics_row2 = [
        ("Cadencia", f"{t_cad:.1f} rpm",    "",                          C_PRIMARY),
        ("kJ",       f"{int(t_kj)}",         f"{t_kj - avg_kj:+.0f} vs media", C_AMBER),
        ("TSS",      f"{int(t_tss)}",        "",                          C_PRIMARY),
        ("Temp",     f"{t_temp:.1f} C",      "",                          C_MUTED),
    ]
    for row in (metrics_row1, metrics_row2):
        pdf.set_x(15)
        for label, val, delta, col in row:
            pdf.metric_card(label, val, delta, col)
        pdf.ln(20)
    pdf.ln(1)

    # ── radar + tabla comparativa ────────────────────────────────────
    pdf.section_title("PERFIL DE RENDIMIENTO vs MEDIA")

    if others:
        radar_bytes = _radar_chart(today, others)
        img_buf = io.BytesIO(radar_bytes)
        # guardar temporal para fpdf
        import tempfile, os
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            tmp.write(radar_bytes)
            tmp_path = tmp.name
        try:
            y_before = pdf.get_y()
            pdf.image(tmp_path, x=15, y=y_before, w=80)
        finally:
            os.unlink(tmp_path)

        # tabla de deltas a la derecha
        pdf.set_xy(100, y_before)
        ana_cols = [("Metrica", 42), ("Hoy", 22), ("Media", 22), ("Delta", 18)]
        pdf.set_fill_color(*C_PRIMARY)
        pdf.set_text_color(255, 255, 255)
        pdf.set_font("Helvetica", "B", 7.5)
        for lbl, w in ana_cols:
            pdf.cell(w, 5.5, safe(lbl), align="C", fill=True)
        pdf.ln()

        ana_rows = [
            ("NP (Potencia norm.)",  f"{int(t_np)}W",  f"{avg_np:.0f}W",  f"{d_np:+.0f}"),
            ("IF (Intensidad)",      f"{t_if:.3f}",    f"{avg_if:.3f}",   f"{t_if-avg_if:+.3f}"),
            ("EF (Eficiencia)",      f"{t_ef:.4f}",    f"{avg_ef:.4f}",   f"{d_ef:+.4f}"),
            ("Cadencia (rpm)",       f"{t_cad:.1f}",   f"{float(np.mean([float(r['cad'] or 0) for r in others])):.1f}", ""),
            ("HR (FC media)",        f"{int(t_hr)}",   f"{avg_hr:.0f}",   f"{d_hr:+.0f}"),
            ("kJ (Energia)",         f"{int(t_kj)}",   f"{avg_kj:.0f}",   f"{t_kj-avg_kj:+.0f}"),
        ]
        for i, (m, vh, vm, vd) in enumerate(ana_rows):
            pdf.set_xy(100, pdf.get_y())
            fill_c = (248, 249, 250) if i % 2 else (255, 255, 255)
            pdf.set_fill_color(*fill_c)
            pdf.set_text_color(*C_TEXT)
            pdf.set_font("Helvetica", "", 7.5)
            for txt, w in zip([m, vh, vm, vd], [42, 22, 22, 18]):
                pdf.cell(w, 5.5, safe(txt), align="C", fill=True)
            pdf.ln()

        pdf.set_y(y_before + 83)

    # ── tabla comparacion completa ───────────────────────────────────
    pdf.section_title(f"TABLA COMPARACION — {n} SESIONES (>= {kj_min} kJ)")

    col_defs = [
        ("Fecha",    24), ("Dur.",     14), ("Km",  12), ("NP W",  12),
        ("IF",       12), ("HR bpm",   12), ("EF",  16), ("Cad",   11),
        ("kJ",       11), ("TSS",      10), ("Temp",10), ("D+ m",  14),
    ]
    pdf._table_header(col_defs)

    for i, r in enumerate(rides):
        bold = r["hoy"]
        txt_col = (233, 69, 96) if r["hoy"] else C_TEXT
        cells = [
            (r["label"],                 24),
            (_fmt_time(r["dur_s"]),       14),
            (f"{r['km'] or '-'}",         12),
            (f"{int(r['np'] or 0)}",      12),
            (f"{(r['if_'] or 0):.3f}",   12),
            (f"{int(r['hr'] or 0)}",      12),
            (f"{(r['ef'] or 0):.4f}",    16),
            (f"{(r['cad'] or 0):.1f}",   11),
            (f"{int(r['kj'] or 0)}",      11),
            (f"{int(r['tss'] or 0)}",     10),
            (f"{(r['temp'] or 0):.1f}",   10),
            (f"{int(r['elev'] or 0)}",    14),
        ]
        pdf._table_row(cells, fill=(i % 2 == 0), bold=bold, text_color=txt_col)

    # fila media
    def _safe_mean(key):
        vals = [float(r[key]) for r in rides if r.get(key) is not None]
        return float(np.mean(vals)) if vals else 0.0

    avg_dur  = int(_safe_mean("dur_s"))
    avg_km   = _safe_mean("km")
    avg_np2  = _safe_mean("np")
    avg_if2  = _safe_mean("if_")
    avg_hr2  = _safe_mean("hr")
    avg_ef2  = _safe_mean("ef")
    avg_cad2 = _safe_mean("cad")
    avg_kj2  = _safe_mean("kj")
    avg_tss2 = _safe_mean("tss")
    avg_temp2= _safe_mean("temp")
    avg_elev2= _safe_mean("elev")

    avg_cells = [
        ("MEDIA",               24),
        (_fmt_time(avg_dur),    14),
        (f"{avg_km:.1f}",       12),
        (f"{avg_np2:.0f}",      12),
        (f"{avg_if2:.3f}",      12),
        (f"{avg_hr2:.0f}",      12),
        (f"{avg_ef2:.4f}",      16),
        (f"{avg_cad2:.1f}",     11),
        (f"{avg_kj2:.0f}",      11),
        (f"{avg_tss2:.0f}",     10),
        (f"{avg_temp2:.1f}",    10),
        (f"{avg_elev2:.0f}",    14),
    ]
    pdf.set_fill_color(22, 33, 62)
    pdf.set_text_color(*C_AMBER)
    pdf.set_font("Helvetica", "B", 7.5)
    for txt, w in avg_cells:
        pdf.cell(w, 5.5, safe(txt), align="C", fill=True)
    pdf.ln()
    pdf.set_font("Helvetica", "", 7)
    pdf.set_text_color(*C_MUTED)
    pdf.cell(0, 4, safe("HOY = sesion analizada | MEDIA incluye todas las sesiones del conjunto"), ln=True)
    pdf.ln(3)

    # ── graficas barras ──────────────────────────────────────────────
    pdf.add_page()
    pdf.section_title(f"COMPARACION VISUAL — 8 METRICAS CLAVE ({n} SESIONES)")
    bars_bytes = _bars_chart(rides)
    import tempfile, os
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        tmp.write(bars_bytes)
        bars_path = tmp.name
    try:
        pdf.image(bars_path, x=15, w=180)
    finally:
        os.unlink(bars_path)
    pdf.ln(3)

    # ── evolucion temporal ───────────────────────────────────────────
    pdf.section_title("EVOLUCION TEMPORAL — NP / IF / EF / FC")
    trend_bytes = _trend_chart(rides)
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        tmp.write(trend_bytes)
        trend_path = tmp.name
    try:
        pdf.image(trend_path, x=15, w=180)
    finally:
        os.unlink(trend_path)
    pdf.ln(3)

    # ── analisis tecnico ─────────────────────────────────────────────
    pdf.add_page()
    pdf.section_title("ANALISIS TECNICO DETALLADO")

    blocks = [
        ("POTENCIA Y CARGA", [
            f"NP {int(t_np)}W = IF {t_if:.3f} sobre FTP ref {ftp}W. Sesion de caracter {'Z2-Z3' if t_if < 0.80 else 'Z3-Z4'} sostenido.",
            f"TSS {int(t_tss)} en {_fmt_time(t_dur)}. Sesion {'alta carga' if t_tss > 200 else 'carga media'}.",
            f"NP {d_np:+.0f}W vs media historica ({avg_np:.0f}W). Sesion {'mas suave' if d_np < 0 else 'mas intensa'} de lo habitual.",
            f"Total energetico {int(t_kj)} kJ. Para rutas objetivo 3000 kJ necesitas ~{3000/t_kj*100:.0f}% mas energia.",
        ]),
        ("FACTOR DE EFICIENCIA AEROBICA (EF)", [
            f"EF = NP / FC = {int(t_np)} / {int(t_hr)} = {t_ef:.4f}. Media historica: {avg_ef:.4f}.",
            f"EF {'por encima' if d_ef > 0 else 'por debajo'} de la media -> {'mejor' if d_ef > 0 else 'menor'} eficiencia cardiaca.",
            f"Con temperatura {t_temp:.1f}C hay penalizacion termica en FC de +3-8 bpm que comprime la EF.",
            "EF >1.10 indica buena forma aerobica. EF <1.00 puede reflejar fatiga o calor excesivo.",
        ]),
        ("CADENCIA Y FC", [
            f"Cadencia {t_cad:.1f} rpm. Optimo resistencia: 80-90 rpm.",
            f"{'Cadencia baja: posible fatiga o desnivel elevado.' if t_cad < 78 else 'Cadencia en rango aceptable.'}",
            f"FC {int(t_hr)} bpm ({d_hr:+.0f} vs media). "
            f"{'Cardio drift esperable en sesiones >3h.' if t_dur > 10800 else ''}",
        ]),
        ("RECOMENDACIONES POST-SESION", [
            f"Recuperacion activa Z1 (<116W) durante 24-48h tras TSS {int(t_tss)}.",
            f"Ingesta carbohidratos 1-1.2 g/kg primeros 30 min. Proteina 0.3 g/kg.",
            f"Rehidratacion estimada ~{t_dur//3600 * 0.7:.1f}L (0.5-1L/h en calor).",
            f"Objetivo proxima sesion similar: NP >{int(t_np)+5}W con FC <={int(t_hr)-3} bpm.",
        ]),
    ]

    for section, lines in blocks:
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_text_color(*C_AMBER)
        pdf.cell(0, 5, safe(section), ln=True)
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(*C_TEXT)
        for line in lines:
            pdf.cell(5, 4.5, "", ln=False)
            pdf.cell(0, 4.5, safe(f"- {line}"), ln=True)
        pdf.ln(2)

    # ── pie ──────────────────────────────────────────────────────────
    pdf.ln(2)
    pdf.set_fill_color(*C_RED)
    pdf.rect(15, pdf.get_y(), 180, 0.5, style="F")
    pdf.ln(2)
    pdf.set_font("Helvetica", "", 7)
    pdf.set_text_color(*C_MUTED)
    pdf.cell(
        0, 5,
        safe(f"Cycling Platform  |  {safe(athlete_name)}  |  FTP ref {ftp}W  |  {datetime.now().strftime('%d/%m/%Y %H:%M')}"),
        ln=True, align="C",
    )

    buf = io.BytesIO()
    pdf.output(buf)
    return buf.getvalue()
