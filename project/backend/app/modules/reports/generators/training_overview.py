"""
Report: Training Overview
Domain: Training (activities + weekly load)
Data: ActivityRecord, weekly aggregates from integrations module

Pages:
  1. Summary stats + weekly TSS chart
  2. Weekly volume (distance + time) chart + activities table
"""

from datetime import date, timedelta

import matplotlib.pyplot as plt
import numpy as np
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.integrations.models import ActivityRecord
from app.modules.integrations.repository import get_weekly_training_summary
from app.modules.reports.utils import (
    HEX_AMBER, HEX_BORDER, HEX_MUTED, HEX_PRIMARY, HEX_TEAL, HEX_TEXT,
    ReportPDF, apply_chart_style, fig_to_bytes,
)

# Standard figure dimensions for this report
_FIG_W = 9.2  # inches

# Displayed chart width in mm
_CHART_W = 172


def _h(fig_h_in: float) -> float:
    """Compute PDF chart height (mm) from figure height in inches."""
    return round(_CHART_W * fig_h_in / _FIG_W, 1)


def _fmt_time(seconds: int | None) -> str:
    if not seconds:
        return "—"
    h, m = divmod(int(seconds) // 60, 60)
    return f"{h}h {m:02d}m" if h else f"{m}m"


def _fmt_dist(meters: float | None) -> str:
    if meters is None:
        return "—"
    return f"{meters / 1000:.1f} km"


def _fmt_power(watts: float | None) -> str:
    if watts is None:
        return "—"
    return f"{int(watts)} W"


def _fmt_float(v: float | None, decimals: int = 1) -> str:
    if v is None:
        return "—"
    return f"{v:.{decimals}f}"


async def _list_all_activities(
    db: AsyncSession, user_id: int, since: date
) -> list[ActivityRecord]:
    result = await db.execute(
        select(ActivityRecord)
        .where(ActivityRecord.user_id == user_id, ActivityRecord.date >= since)
        .order_by(ActivityRecord.date.desc())
        .limit(500)
    )
    return list(result.scalars().all())


def _chart_weekly_tss(weekly: list[dict]) -> bytes:
    """Bar chart: weekly TSS over the last N weeks."""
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
        if not weekly:
            fig, ax = plt.subplots(figsize=(_FIG_W, 3.8))
            ax.text(0.5, 0.5, "No data available", ha="center", va="center",
                    transform=ax.transAxes, color=HEX_MUTED)
            apply_chart_style(ax)
            fig.tight_layout(pad=1.2)
            return fig_to_bytes(fig)

        labels = [str(r["week_start"])[-5:] for r in weekly]  # MM-DD
        values = [float(r["total_tss"]) for r in weekly]

        fig, ax = plt.subplots(figsize=(_FIG_W, 3.8))
        bars = ax.bar(labels, values, color=HEX_PRIMARY, width=0.6, zorder=3)

        # Colour the most recent bar amber
        if bars:
            bars[-1].set_color(HEX_AMBER)

        ax.set_title("Weekly Training Load (TSS)", pad=8)
        ax.set_ylabel("TSS", labelpad=6)
        ax.set_xlabel("Week starting", labelpad=6)

        for bar, val in zip(bars, values):
            if val > 0:
                ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 1,
                        f"{int(val)}", ha="center", va="bottom", fontsize=7,
                        color=HEX_TEXT)

        apply_chart_style(ax)
        plt.xticks(rotation=45, ha="right")
        fig.tight_layout(pad=1.2)
        return fig_to_bytes(fig)


def _chart_weekly_volume(weekly: list[dict]) -> bytes:
    """Grouped bar chart: weekly distance (km) and time (h)."""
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
        if not weekly:
            fig, ax = plt.subplots(figsize=(_FIG_W, 3.8))
            ax.text(0.5, 0.5, "No data available", ha="center", va="center",
                    transform=ax.transAxes, color=HEX_MUTED)
            apply_chart_style(ax)
            fig.tight_layout(pad=1.2)
            return fig_to_bytes(fig)

        labels = [str(r["week_start"])[-5:] for r in weekly]
        distances = [float(r["total_distance_m"]) / 1000 for r in weekly]
        hours = [float(r["total_seconds"]) / 3600 for r in weekly]

        x = np.arange(len(labels))
        width = 0.38

        fig, ax1 = plt.subplots(figsize=(_FIG_W, 3.8))
        ax2 = ax1.twinx()

        ax1.bar(x - width / 2, distances, width, color=HEX_PRIMARY,
                label="Distance (km)", zorder=3)
        ax2.bar(x + width / 2, hours, width, color=HEX_TEAL, alpha=0.85,
                label="Time (h)", zorder=3)

        ax1.set_xticks(x)
        ax1.set_xticklabels(labels, rotation=45, ha="right")
        ax1.set_ylabel("Distance (km)", color=HEX_PRIMARY, labelpad=6)
        ax2.set_ylabel("Time (h)", color=HEX_TEAL, labelpad=6)
        ax1.set_title("Weekly Volume", pad=8)

        ax1.tick_params(axis="y", colors=HEX_PRIMARY)
        ax2.tick_params(axis="y", colors=HEX_TEAL)

        apply_chart_style(ax1)
        ax2.set_facecolor("none")
        ax2.grid(False)

        lines1, labels1 = ax1.get_legend_handles_labels()
        lines2, labels2 = ax2.get_legend_handles_labels()
        ax1.legend(lines1 + lines2, labels1 + labels2, loc="upper left")

        fig.tight_layout(pad=1.2)
        return fig_to_bytes(fig)


async def generate(
    db: AsyncSession,
    user_id: int,
    days: int,
    user_name: str,
) -> bytes:
    """Generate the Training Overview PDF and return the raw bytes."""
    since = date.today() - timedelta(days=days)
    weeks = max(4, days // 7)

    activities = await _list_all_activities(db, user_id, since)
    weekly = await get_weekly_training_summary(db, user_id, weeks=weeks)

    # ── Summary stats ──────────────────────────────────────────────────────
    total_acts   = len(activities)
    total_dist_m = sum(a.distance_meters or 0 for a in activities)
    total_time_s = sum(a.moving_time_seconds or 0 for a in activities)
    total_tss    = sum(float(a.training_load or 0) for a in activities)
    avg_if = (
        sum(float(a.intensity_factor) for a in activities if a.intensity_factor)
        / max(1, sum(1 for a in activities if a.intensity_factor))
    )

    # ── Charts ─────────────────────────────────────────────────────────────
    chart_tss    = _chart_weekly_tss(weekly)
    chart_volume = _chart_weekly_volume(weekly)

    # ── Build PDF ──────────────────────────────────────────────────────────
    period_str = (
        f"Ultimos {days} dias  "
        f"({since.strftime('%d %b %Y')} – {date.today().strftime('%d %b %Y')})"
    )
    pdf = ReportPDF("Entrenamiento — Resumen", user_name, period_str)
    pdf.add_page()

    # ── Page 1: Stats + weekly TSS ─────────────────────────────────────────
    pdf.section_header("Resumen del periodo")
    pdf.stat_row([
        ("Actividades",  str(total_acts),            "total"),
        ("Distancia",    f"{total_dist_m/1000:.0f}", "km"),
        ("Tiempo",       _fmt_time(total_time_s),    "horas"),
        ("Carga total",  f"{total_tss:.0f}",          "TSS"),
        ("IF medio",     _fmt_float(avg_if, 2),       "ratio"),
    ])

    pdf.section_header("Carga semanal (TSS)")
    pdf.add_chart(chart_tss, w=_CHART_W, h=_h(3.8))

    pdf.section_header("Volumen semanal")
    pdf.add_chart(chart_volume, w=_CHART_W, h=_h(3.8))

    # ── Page 2: Activities table ────────────────────────────────────────────
    pdf.add_page()
    pdf.section_header(f"Actividades ({min(len(activities), 50)} mas recientes)")

    # 8 columns, sum = 180 mm exactly
    headers   = ["Fecha", "Nombre", "Tipo", "Distancia", "Tiempo", "Pot. norm.", "FC media", "TSS"]
    col_w     = [22, 50, 20, 20, 18, 22, 16, 12]   # sum = 180
    aligns    = ["C", "L", "C", "C", "C", "C", "C", "C"]

    rows = []
    for a in activities[:50]:
        name = (a.name or "—")
        if len(name) > 28:
            name = name[:27] + "…"
        rows.append([
            str(a.date),
            name,
            (a.activity_type or "—")[:12],
            _fmt_dist(a.distance_meters),
            _fmt_time(a.moving_time_seconds),
            _fmt_power(a.normalized_power_watts),
            f"{int(a.avg_heart_rate)} bpm" if a.avg_heart_rate else "—",
            f"{float(a.training_load):.0f}" if a.training_load else "—",
        ])

    pdf.simple_table(headers, rows, col_w, aligns)

    # ── Interpretation note ───────────────────────────────────────────────
    pdf.ln(2)
    pdf.note_box(
        "TSS (Training Stress Score): medida de la carga de entrenamiento por sesion. "
        "IF (Intensity Factor): intensidad relativa al FTP (1.0 = esfuerzo al FTP). "
        "Valores IF > 1.05 indican trabajo sobre el umbral."
    )

    return bytes(pdf.output())
