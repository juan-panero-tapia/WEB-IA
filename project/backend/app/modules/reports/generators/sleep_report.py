"""
Report: Sleep & Recovery (Sueno y Recuperacion)
Domain: sleep module
Data: SleepRecord (phases, scores, SpO2, HR, respiration)

Pages:
  1. Summary stats + stacked bar chart (deep/REM/light per night)
  2. Sleep score trend + per-night data table
"""

from datetime import date, timedelta

import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import numpy as np
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.form.models import FormRecord
from app.modules.sleep.repository import list_sleep_records_since
from app.modules.reports.utils import (
    C_TEXT, HEX_AMBER, HEX_BORDER, HEX_MUTED, HEX_PRIMARY, HEX_PURPLE,
    HEX_TEAL, HEX_TEXT, ReportPDF, apply_chart_style, fig_to_bytes,
)

_DEEP_COL  = "#1D4ED8"   # deep blue
_REM_COL   = "#7C3AED"   # purple
_LIGHT_COL = "#93C5FD"   # light blue
_SCORE_COL = HEX_AMBER

_FIG_W   = 9.2   # inches
_CHART_W = 172   # mm


def _h(fig_h_in: float) -> float:
    return round(_CHART_W * fig_h_in / _FIG_W, 1)


def _secs_to_h(s) -> float | None:
    return round(s / 3600, 2) if s else None


def _fmt_h(v) -> str:
    if v is None:
        return "—"
    h = int(v)
    m = int((v - h) * 60)
    return f"{h}h {m:02d}m"


def _fmt_float(v, d=1, suffix="") -> str:
    if v is None:
        return "—"
    return f"{float(v):.{d}f}{suffix}"


def _chart_sleep_phases(records) -> bytes:
    """Stacked bar: deep / REM / light sleep per night, with score line."""
    with plt.rc_context({
        "font.family": "DejaVu Sans",
        "font.size": 8.5,
        "axes.titlesize": 10,
        "axes.titleweight": "bold",
        "axes.labelsize": 8,
        "xtick.labelsize": 7.5,
        "ytick.labelsize": 7.5,
        "legend.fontsize": 7.5,
        "legend.framealpha": 0.85,
    }):
        labels = [r.date.strftime("%d %b") for r in records]
        # Stacked bars must be numeric — use 0 as fallback (not NaN) for bar segments
        deep  = [_secs_to_h(r.deep_sleep_seconds)  or 0 for r in records]
        rem   = [_secs_to_h(r.rem_sleep_seconds)   or 0 for r in records]
        light = [_secs_to_h(r.light_sleep_seconds) or 0 for r in records]
        # Score line — use np.nan for missing values so gaps render correctly
        scores = [float(r.sleep_score) if r.sleep_score is not None else np.nan
                  for r in records]

        fig, ax1 = plt.subplots(figsize=(_FIG_W, 3.8))

        ax1.bar(labels, deep,  color=_DEEP_COL,  label="Profundo", zorder=3)
        ax1.bar(labels, rem,   color=_REM_COL,   label="REM",
                bottom=deep, zorder=3)
        ax1.bar(labels, light, color=_LIGHT_COL, label="Ligero",
                bottom=[d + r for d, r in zip(deep, rem)], zorder=3)

        ax1.set_ylabel("Horas", labelpad=6)
        ax1.set_title("Fases del sueno por noche", pad=8)

        # Score on right axis
        has_scores = any(not np.isnan(s) for s in scores)
        if has_scores:
            ax2 = ax1.twinx()
            ax2.plot(labels, scores, color=_SCORE_COL, linewidth=2,
                     marker="o", markersize=4, label="Sleep Score", zorder=5)
            ax2.set_ylim(0, 100)
            ax2.set_ylabel("Score (0-100)", color=_SCORE_COL, labelpad=6)
            ax2.tick_params(axis="y", colors=_SCORE_COL)
            ax2.set_facecolor("none")
            ax2.grid(False)
            h2, l2 = ax2.get_legend_handles_labels()
            h1, l1 = ax1.get_legend_handles_labels()
            ax1.legend(h1 + h2, l1 + l2, loc="upper left")
        else:
            ax1.legend(loc="upper left")

        apply_chart_style(ax1)
        plt.xticks(rotation=45, ha="right")
        fig.tight_layout(pad=1.2)
        return fig_to_bytes(fig)


def _chart_score_trend(records) -> bytes:
    """Sleep score trend over time."""
    with plt.rc_context({
        "font.family": "DejaVu Sans",
        "font.size": 8.5,
        "axes.titlesize": 10,
        "axes.titleweight": "bold",
        "axes.labelsize": 8,
        "xtick.labelsize": 7.5,
        "ytick.labelsize": 7.5,
        "legend.fontsize": 7.5,
        "legend.framealpha": 0.85,
    }):
        with_score = [(r.date, r.sleep_score) for r in records if r.sleep_score is not None]
        if not with_score:
            fig, ax = plt.subplots(figsize=(_FIG_W, 2.8))
            ax.text(0.5, 0.5, "Sin datos de Sleep Score", ha="center", va="center",
                    transform=ax.transAxes, color=HEX_MUTED)
            apply_chart_style(ax)
            fig.tight_layout(pad=1.2)
            return fig_to_bytes(fig)

        dates_s  = [x[0] for x in with_score]
        scores_s = [float(x[1]) for x in with_score]

        fig, ax = plt.subplots(figsize=(_FIG_W, 2.8))
        ax.fill_between(dates_s, scores_s, alpha=0.2, color=_SCORE_COL)
        ax.plot(dates_s, scores_s, color=_SCORE_COL, linewidth=2,
                marker="o", markersize=3, zorder=4)
        ax.axhline(70, color=HEX_TEAL,  linewidth=0.8, linestyle="--", label="Bueno (70)",    zorder=2)
        ax.axhline(50, color=HEX_MUTED, linewidth=0.8, linestyle="--", label="Regular (50)", zorder=2)
        ax.set_ylim(0, 100)
        ax.set_ylabel("Score", labelpad=6)
        ax.set_title("Evolucion del Sleep Score", pad=8)
        ax.legend(loc="lower right")

        apply_chart_style(ax)
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
        ax.xaxis.set_major_locator(mdates.AutoDateLocator())
        plt.setp(ax.xaxis.get_majorticklabels(), rotation=40, ha="right")
        fig.tight_layout(pad=1.2)
        return fig_to_bytes(fig)


async def generate(
    db: AsyncSession,
    user_id: int,
    days: int,
    user_name: str,
) -> bytes:
    since   = date.today() - timedelta(days=days)
    records = await list_sleep_records_since(db, user_id, since)
    records_asc = sorted(records, key=lambda r: r.date)

    period_str = (
        f"Ultimos {days} dias  "
        f"({since.strftime('%d %b %Y')} – {date.today().strftime('%d %b %Y')})"
    )
    pdf = ReportPDF("Sueno y Recuperacion", user_name, period_str)
    pdf.add_page()

    if not records_asc:
        pdf.set_font("Helvetica", "", 10)
        pdf.set_text_color(*C_TEXT)
        pdf.cell(0, 10,
                 "Sin datos de sueno para el periodo seleccionado. "
                 "Conecta Garmin Connect para sincronizar datos de sueno.", ln=True)
        return bytes(pdf.output())

    # ── Fetch Dynamic Wellness Data (HRV, resting_hr) from FormRecord ───────
    dates = [r.date for r in records_asc]
    q = select(FormRecord).where(FormRecord.user_id == user_id, FormRecord.date.in_(dates))
    result = await db.execute(q)
    form_records = {fr.date: fr for fr in result.scalars().all()}

    # ── Summary stats ──────────────────────────────────────────────────────
    total_h = [_secs_to_h(r.total_sleep_seconds) for r in records_asc if r.total_sleep_seconds]
    deep_h  = [_secs_to_h(r.deep_sleep_seconds)  for r in records_asc if r.deep_sleep_seconds]
    rem_h   = [_secs_to_h(r.rem_sleep_seconds)   for r in records_asc if r.rem_sleep_seconds]
    scores  = [r.sleep_score for r in records_asc if r.sleep_score is not None]
    
    hrvs = [float(fr.hrv) for fr in form_records.values() if fr and fr.hrv is not None]
    rhrs = [float(fr.resting_hr) for fr in form_records.values() if fr and fr.resting_hr is not None]

    avg_total = round(sum(total_h) / len(total_h), 2) if total_h else None
    avg_deep  = round(sum(deep_h) / len(deep_h), 2)   if deep_h  else None
    avg_rem   = round(sum(rem_h) / len(rem_h), 2)     if rem_h   else None
    avg_score = round(sum(scores) / len(scores), 1)   if scores  else None
    avg_hrv   = round(sum(hrvs) / len(hrvs), 1)       if hrvs    else None
    avg_rhr   = round(sum(rhrs) / len(rhrs), 1)       if rhrs    else None
    latest    = records_asc[-1]

    pdf.section_header("Resumen del periodo")
    pdf.stat_row([
        ("Sueno (media)",         _fmt_h(avg_total),       "promedio"),
        ("Sleep Score (media)",   _fmt_float(avg_score, 1), "/ 100"),
        ("HRV (media)",           _fmt_float(avg_hrv, 1, " ms") if avg_hrv else "—", "promedio"),
        ("FC Reposo (media)",     _fmt_float(avg_rhr, 1, " bpm") if avg_rhr else "—", "promedio"),
        ("Noches registradas",    str(len(records_asc)),   "noches"),
    ])

    # Latest night card
    pdf.ln(2)
    pdf.section_header("Ultima noche registrada")
    latest_fr = form_records.get(latest.date)
    latest_hrv = _fmt_float(latest_fr.hrv, 0, " ms") if latest_fr and latest_fr.hrv is not None else "—"
    latest_rhr = f"{latest_fr.resting_hr} bpm" if latest_fr and latest_fr.resting_hr is not None else "—"
    latest_spo2 = _fmt_float(latest.avg_spo2, 1, "%") if latest.avg_spo2 else "—"

    pdf.stat_row([
        ("Fecha / Total",       f"{latest.date.strftime('%d %b')}  ({_fmt_h(_secs_to_h(latest.total_sleep_seconds))})", ""),
        ("Sleep Score",         str(latest.sleep_score) if latest.sleep_score else "—", "/ 100"),
        ("HRV Noche",           latest_hrv, ""),
        ("FC Reposo (RHR)",     latest_rhr, ""),
        ("SpO2 / Resp.",        f"{latest_spo2} / {_fmt_float(latest.avg_respiration, 1, ' rpm')}", ""),
    ])

    # ── Page 1 charts ──────────────────────────────────────────────────────
    pdf.section_header("Fases del sueno (ultimas noches)")
    last_n = records_asc[-30:]
    pdf.add_chart(_chart_sleep_phases(last_n), w=_CHART_W, h=_h(3.8))

    # ── Page 2: Score trend + table ────────────────────────────────────────
    pdf.add_page()
    pdf.section_header("Evolucion del Sleep Score")
    pdf.add_chart(_chart_score_trend(records_asc), w=_CHART_W, h=_h(2.8))

    pdf.ln(2)
    pdf.note_box(
        "Correlacion Fisiologica y Recuperacion:\n"
        "• Sleep Score >= 70: Sueno de calidad reparadora. Rango optimo Profundo (15-25%), REM (20-25%).\n"
        "• HRV (Variabilidad de la Frecuencia Cardiaca): Valores estables o elevados indican balance del sistema nervioso autonomo (predominancia parasimpatica, apto para cargas intensas). Una caida del 15%+ sugiere fatiga o estres sistemico.\n"
        "• FC Reposo (RHR) y SpO2: Pulsaciones nocturnas bajas y SpO2 estable (95%+) confirman una correcta oxigenacion celular y asimilacion del entrenamiento cardiovascular."
    )

    pdf.ln(3)
    pdf.section_header("Datos por noche")
    table_rows = []
    for r in records_asc[::-1][:40]:
        fr = form_records.get(r.date)
        hrv_val = _fmt_float(fr.hrv, 0, " ms") if fr and fr.hrv is not None else "—"
        rhr_val = str(fr.resting_hr) if fr and fr.resting_hr is not None else "—"
        spo2 = _fmt_float(r.avg_spo2, 0, "%") if r.avg_spo2 else "—"
        
        table_rows.append([
            r.date.strftime("%d/%m"),
            _fmt_h(_secs_to_h(r.total_sleep_seconds)),
            _fmt_h(_secs_to_h(r.deep_sleep_seconds)),
            _fmt_h(_secs_to_h(r.rem_sleep_seconds)),
            str(r.sleep_score) if r.sleep_score is not None else "—",
            rhr_val,
            str(r.avg_heart_rate) if r.avg_heart_rate else "—",
            spo2,
            hrv_val,
        ])
        
    pdf.simple_table(
        ["Fecha", "Total", "Prof.", "REM", "Score", "FC Rep.", "FC Med.", "SpO2", "HRV"],
        table_rows,
        col_widths=[22, 20, 20, 20, 16, 20, 20, 20, 22],  # sum = 180
        alignments=["C"] * 9,
    )

    return bytes(pdf.output())
