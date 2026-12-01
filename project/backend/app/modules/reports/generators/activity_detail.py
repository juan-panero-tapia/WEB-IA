"""
Report: Activity Detail
Domain: Training (single activity)
Data: ActivityRecord from integrations module

Pages:
  1. Key metrics stat cards + activity metadata
  2. Power/HR chart (if raw_data contains stream-level data)
"""

from datetime import timedelta

import matplotlib.pyplot as plt
import numpy as np
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.integrations.repository import get_activity_by_id
from app.modules.reports.utils import (
    C_PRIMARY, C_RED, C_TEXT, HEX_MUTED, HEX_PRIMARY, HEX_RED, HEX_TEAL,
    ReportPDF, apply_chart_style, fig_to_bytes, safe,
)


def _fmt_time(seconds: int | None) -> str:
    if not seconds:
        return "—"
    h, m, s = int(seconds) // 3600, (int(seconds) % 3600) // 60, int(seconds) % 60
    if h:
        return f"{h}h {m:02d}m {s:02d}s"
    return f"{m}m {s:02d}s"


def _fmt_float(v, decimals: int = 1, suffix: str = "") -> str:
    if v is None:
        return "—"
    return f"{float(v):.{decimals}f}{suffix}"


def _chart_power_hr(watts_list: list, hr_list: list) -> bytes:
    """Smoothed power and HR over time for a single activity stream."""
    t = list(range(len(watts_list)))

    def smooth(data, window=30):
        if len(data) < window:
            return data
        kernel = np.ones(window) / window
        return list(np.convolve(data, kernel, mode="same"))

    fig, ax1 = plt.subplots(figsize=(9, 3.5))
    ax2 = ax1.twinx()

    ax1.fill_between(t, smooth(watts_list), alpha=0.3, color=HEX_PRIMARY, zorder=2)
    ax1.plot(t, smooth(watts_list), color=HEX_PRIMARY, linewidth=1.2,
             label="Potencia (W)", zorder=3)

    ax2.plot(t, smooth(hr_list), color=HEX_RED, linewidth=1.2,
             label="FC (bpm)", zorder=3)

    ax1.set_ylabel("Potencia (W)", color=HEX_PRIMARY, labelpad=6)
    ax2.set_ylabel("FC (bpm)", color=HEX_RED, labelpad=6)
    ax1.set_xlabel("Tiempo (s)", labelpad=6)
    ax1.set_title("Potencia y Frecuencia Cardíaca", pad=8)

    ax1.tick_params(axis="y", colors=HEX_PRIMARY)
    ax2.tick_params(axis="y", colors=HEX_RED)

    apply_chart_style(ax1)
    ax2.set_facecolor("none")
    ax2.grid(False)

    h1, l1 = ax1.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax1.legend(h1 + h2, l1 + l2, fontsize=7, loc="upper right")

    fig.tight_layout()
    return fig_to_bytes(fig)


def _extract_streams(raw_data: dict | None) -> tuple[list, list]:
    """Try to extract power and HR lists from raw_data JSONB."""
    if not raw_data:
        return [], []
    watts = raw_data.get("watts") or raw_data.get("power") or []
    hr    = raw_data.get("heartrate") or raw_data.get("heart_rate") or []
    if len(watts) > 30 and len(hr) > 30:
        return list(map(float, watts)), list(map(float, hr))
    return [], []


async def generate(
    db: AsyncSession,
    user_id: int,
    activity_id: int,
    user_name: str,
) -> bytes:
    """Generate the Activity Detail PDF and return the raw bytes."""
    activity = await get_activity_by_id(db, user_id, activity_id)
    if not activity:
        # Return a minimal "not found" PDF
        pdf = ReportPDF("Actividad no encontrada", user_name)
        pdf.add_page()
        pdf.set_font("Helvetica", "", 10)
        pdf.cell(0, 10, "La actividad solicitada no existe o no pertenece a este usuario.", ln=True)
        return bytes(pdf.output())

    name = activity.name or "Actividad sin nombre"
    date_str = activity.date.strftime("%d %b %Y") if activity.date else ""

    # ── Build PDF ──────────────────────────────────────────────────────────
    pdf = ReportPDF(safe(name), user_name, date_str)
    pdf.add_page()

    # ── Main stats ─────────────────────────────────────────────────────────
    pdf.section_header("Métricas principales")
    pdf.stat_row([
        ("Duración",     _fmt_time(activity.moving_time_seconds), ""),
        ("Distancia",    _fmt_float(activity.distance_meters and activity.distance_meters / 1000, 2), "km"),
        ("Pot. media",   _fmt_float(activity.avg_power_watts, 0), "W"),
        ("Pot. norm.",   _fmt_float(activity.normalized_power_watts, 0), "W"),
        ("FC media",     _fmt_float(activity.avg_heart_rate, 0), "bpm"),
    ])
    pdf.ln(2)
    pdf.stat_row([
        ("Carga (TSS)",  _fmt_float(activity.training_load, 0), "puntos"),
        ("IF",           _fmt_float(float(activity.intensity_factor) if activity.intensity_factor else None, 3), "ratio"),
        ("EF",           _fmt_float(float(activity.efficiency_factor) if activity.efficiency_factor else None, 3), "ratio"),
        ("Kilojulios",   _fmt_float(activity.kilojoules, 0), "kJ"),
        ("Tipo",         safe(activity.activity_type or "—"), ""),
    ])
    pdf.ln(4)

    # ── Metadata box ──────────────────────────────────────────────────────
    pdf.section_header("Información de la actividad")
    meta_lines = [
        f"Fecha:       {date_str}",
        f"Nombre:      {safe(activity.name or '—')}",
        f"Tipo:        {safe(activity.activity_type or '—')}",
        f"Fuente:      {safe(activity.source or '—')}",
        f"ID externo:  {safe(str(activity.external_id or '—'))}",
    ]
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(*C_TEXT)
    for line in meta_lines:
        pdf.cell(0, 5.5, safe(line), ln=True)
    pdf.ln(4)

    # ── Power/HR chart from streams (if available) ─────────────────────────
    watts_list, hr_list = _extract_streams(activity.raw_data)
    if watts_list and hr_list:
        pdf.section_header("Potencia y Frecuencia Cardíaca")
        chart = _chart_power_hr(watts_list, hr_list)
        pdf.add_chart(chart, h=80)
    else:
        pdf.note_box(
            "Los datos de series temporales (potencia/FC segundo a segundo) no están "
            "disponibles para esta actividad. Solo se muestran las métricas agregadas."
        )

    # ── Intensity interpretation ──────────────────────────────────────────
    pdf.ln(2)
    if activity.intensity_factor:
        ifv = float(activity.intensity_factor)
        if ifv >= 1.05:
            zone = "Trabajo sobre umbral (IF ≥ 1.05): esfuerzo de alta intensidad."
        elif ifv >= 0.85:
            zone = "Trabajo cerca del umbral (IF 0.85–1.05): esfuerzo sostenido."
        elif ifv >= 0.65:
            zone = "Zona aeróbica (IF 0.65–0.85): endurance o fondo."
        else:
            zone = "Recuperación / baja intensidad (IF < 0.65)."
        pdf.note_box(f"Interpretación del IF ({ifv:.3f}): {zone}")

    return bytes(pdf.output())
