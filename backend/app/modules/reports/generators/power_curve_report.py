from __future__ import annotations

from statistics import mean

import matplotlib.pyplot as plt
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.form.service import get_power_curve
from app.modules.reports.utils import HEX_AMBER, HEX_PRIMARY, HEX_TEXT, ReportPDF, apply_chart_style, fig_to_bytes

_FIG_W = 9.2
_CHART_W = 172


def _h(fig_h_in: float) -> float:
    return round(_CHART_W * fig_h_in / _FIG_W, 1)


def _chart_power_curve(current_curve: list[dict], previous_curve: list[dict]) -> bytes:
    labels = [point["label"] for point in current_curve]
    current = [point["watts"] for point in current_curve]
    previous_map = {point["duration_seconds"]: point["watts"] for point in previous_curve}
    previous = [previous_map.get(point["duration_seconds"]) for point in current_curve]

    fig, ax = plt.subplots(figsize=(_FIG_W, 4.2))
    ax.plot(labels, current, color=HEX_PRIMARY, linewidth=2.4, marker="o", label="Periodo actual")
    if any(value is not None for value in previous):
        ax.plot(labels, previous, color=HEX_AMBER, linewidth=2.0, linestyle="--", marker="o", label="Periodo anterior")

    ymax = max([value or 0 for value in current + previous] + [1])
    ax.set_ylim(0, ymax * 1.18)
    for idx, value in enumerate(current):
        if value is None:
            continue
        previous_value = previous[idx] if idx < len(previous) and previous[idx] is not None else value
        label_anchor = max(value, previous_value)
        ax.annotate(
            f"{round(value)}W",
            xy=(idx, label_anchor),
            xytext=(0, 12),
            textcoords="offset points",
            ha="center",
            va="bottom",
            fontsize=7,
            color=HEX_TEXT,
            zorder=4,
            clip_on=False,
        )

    ax.set_title("Curva de potencia (mean maximal power)")
    ax.set_ylabel("Potencia maxima media (W)")
    ax.set_xlabel("Duracion")
    ax.legend(loc="upper right")
    apply_chart_style(ax)
    fig.tight_layout(pad=1.0)
    return fig_to_bytes(fig)


def _rows_for_table(current_curve: list[dict], previous_curve: list[dict]) -> list[list[str]]:
    previous_map = {point["duration_seconds"]: point["watts"] for point in previous_curve}
    rows: list[list[str]] = []
    for point in current_curve:
        current = point["watts"]
        previous = previous_map.get(point["duration_seconds"])
        delta = "-"
        if current is not None and previous is not None:
            diff = current - previous
            delta = f"{diff:+.1f} W"
        rows.append([
            point["label"],
            f"{current:.1f} W" if current is not None else "-",
            f"{previous:.1f} W" if previous is not None else "-",
            delta,
        ])
    return rows


def _best_peak(curve: list[dict]) -> float | None:
    values = [point["watts"] for point in curve if point["watts"] is not None]
    return max(values) if values else None


def _average_curve(curve: list[dict]) -> float | None:
    values = [point["watts"] for point in curve if point["watts"] is not None]
    return mean(values) if values else None


async def generate(db: AsyncSession, user_id: int, days: int, user_name: str) -> bytes:
    current_curve = await get_power_curve(db, user_id, days=days)
    previous_curve = await get_power_curve(db, user_id, days=days, offset_days=days)

    period = f"Ultimos {days} dias"
    pdf = ReportPDF("Curva de potencia", user_name=user_name, period=period)
    pdf.add_page()

    pdf.section_header("Resumen")
    peak_current = _best_peak(current_curve)
    peak_previous = _best_peak(previous_curve)
    avg_current = _average_curve(current_curve)
    avg_previous = _average_curve(previous_curve)
    peak_delta = peak_current - peak_previous if peak_current is not None and peak_previous is not None else None

    pdf.stat_row([
        ("Periodo", f"{days}", "dias"),
        ("Pico actual", f"{peak_current:.0f}" if peak_current is not None else "-", "W"),
        ("Pico previo", f"{peak_previous:.0f}" if peak_previous is not None else "-", "W"),
        ("Delta pico", f"{peak_delta:+.0f}" if peak_delta is not None else "-", "W"),
        ("Media curva", f"{avg_current:.0f}" if avg_current is not None else "-", "W"),
    ])

    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(30, 41, 59)
    pdf.multi_cell(0, 5, (
        "La curva de potencia reúne todos los mejores esfuerzos registrados segundo a segundo "
        "y muestra la mejor potencia media alcanzada en cada duracion objetivo. "
        "Se compara con el periodo inmediatamente anterior para detectar si el atleta esta mejorando "
        "en esfuerzos explosivos, VO2 o resistencia larga."
    ))
    pdf.ln(2)

    pdf.section_header("Grafica comparativa")
    pdf.add_chart(_chart_power_curve(current_curve, previous_curve), w=_CHART_W, h=_h(4.2))

    pdf.section_header("Tabla por duraciones")
    pdf.simple_table(
        ["Duracion", "Actual", "Previo", "Delta"],
        _rows_for_table(current_curve, previous_curve),
        col_widths=[28, 42, 42, 42],
        alignments=["C", "C", "C", "C"],
    )

    return bytes(pdf.output(dest="S"))
