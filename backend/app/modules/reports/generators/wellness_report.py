"""
Report: Wellness (Bienestar y Peso)
Domain: wellness module
Data: WellnessEntry (survey answers), WeightEntry

Pages:
  1. Weight trend chart + summary stats
  2. Survey scores multi-line chart + stats table
"""

from datetime import date, timedelta

import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import numpy as np
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.wellness.models import WeightEntry, WellnessEntry, WellnessConfig, UserWellnessConfig
from app.modules.reports.utils import (
    C_TEXT, HEX_AMBER, HEX_BORDER, HEX_GREEN, HEX_MUTED, HEX_PRIMARY,
    HEX_RED, HEX_TEAL, HEX_TEXT, ReportPDF, apply_chart_style, fig_to_bytes, safe,
)

# Colors for up to 8 survey fields
_SURVEY_COLORS = [HEX_PRIMARY, HEX_TEAL, HEX_AMBER, HEX_RED, HEX_GREEN,
                  "#7C3AED", "#DB2777", "#0369A1"]

_FIG_W   = 9.2   # inches
_CHART_W = 172   # mm


def _h(fig_h_in: float) -> float:
    return round(_CHART_W * fig_h_in / _FIG_W, 1)


def _fmt_float(v, d=1, suffix="") -> str:
    if v is None:
        return "—"
    return f"{float(v):.{d}f}{suffix}"


async def _all_weight_entries(db: AsyncSession, user_id: int, since: date) -> list:
    result = await db.execute(
        select(WeightEntry)
        .where(WeightEntry.user_id == user_id, WeightEntry.date >= since)
        .order_by(WeightEntry.date.asc())
    )
    return list(result.scalars().all())


async def _all_wellness_entries(db: AsyncSession, user_id: int, since: date) -> list:
    result = await db.execute(
        select(WellnessEntry)
        .where(WellnessEntry.user_id == user_id, WellnessEntry.date >= since)
        .order_by(WellnessEntry.date.asc())
    )
    return list(result.scalars().all())


async def _get_field_labels(db: AsyncSession, user_id: int) -> dict[str, str]:
    """Return {key: label} from user config (fallback to global)."""
    user_cfg = await db.scalar(
        select(UserWellnessConfig).where(UserWellnessConfig.user_id == user_id)
    )
    if user_cfg and user_cfg.fields:
        fields = user_cfg.fields
    else:
        global_cfg = await db.scalar(select(WellnessConfig).limit(1))
        fields = global_cfg.fields if global_cfg else []
    return {f["key"]: f.get("label", f["key"]) for f in fields if f.get("active", True)}


def _chart_weight(entries) -> bytes:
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
        dates   = [e.date for e in entries]
        weights = [float(e.weight_kg) for e in entries]

        fig, ax = plt.subplots(figsize=(_FIG_W, 3.0))
        ax.fill_between(dates, weights, alpha=0.15, color=HEX_PRIMARY)
        ax.plot(dates, weights, color=HEX_PRIMARY, linewidth=2,
                marker="o", markersize=3, zorder=4, label="Peso (kg)")

        if len(weights) >= 2:
            trend = [weights[0] + (weights[-1] - weights[0]) * i / (len(weights) - 1)
                     for i in range(len(weights))]
            ax.plot(dates, trend, color=HEX_MUTED, linewidth=1,
                    linestyle="--", label="Tendencia", zorder=3)

        ax.set_ylabel("kg", labelpad=6)
        ax.set_title("Evolucion del peso corporal", pad=8)
        ax.legend()
        apply_chart_style(ax)
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
        ax.xaxis.set_major_locator(mdates.AutoDateLocator())
        plt.setp(ax.xaxis.get_majorticklabels(), rotation=40, ha="right")
        fig.tight_layout(pad=1.2)
        return fig_to_bytes(fig)


def _chart_survey_scores(entries, field_labels: dict[str, str]) -> bytes:
    """Multi-line chart: one line per numeric survey field."""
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
        if not entries or not field_labels:
            fig, ax = plt.subplots(figsize=(_FIG_W, 3.8))
            ax.text(0.5, 0.5, "Sin datos de encuesta", ha="center", va="center",
                    transform=ax.transAxes, color=HEX_MUTED)
            apply_chart_style(ax)
            fig.tight_layout(pad=1.2)
            return fig_to_bytes(fig)

        # Filter entries that have at least one numeric value
        valid_entries = []
        for entry in entries:
            for key in field_labels:
                val = entry.values.get(key)
                if val is not None:
                    try:
                        float(val)
                        valid_entries.append(entry)
                        break
                    except (ValueError, TypeError):
                        pass

        if not valid_entries:
            fig, ax = plt.subplots(figsize=(_FIG_W, 3.8))
            ax.text(0.5, 0.5, "Sin campos numericos en la encuesta",
                    ha="center", va="center", transform=ax.transAxes, color=HEX_MUTED)
            apply_chart_style(ax)
            fig.tight_layout(pad=1.2)
            return fig_to_bytes(fig)

        # Collect per-field time series, using np.nan for missing values
        all_dates = [e.date for e in valid_entries]
        series: dict[str, list] = {}

        for key in field_labels:
            vals = []
            has_data = False
            for entry in valid_entries:
                val = entry.values.get(key)
                if val is None:
                    vals.append(np.nan)
                else:
                    try:
                        vals.append(float(val))
                        has_data = True
                    except (ValueError, TypeError):
                        vals.append(np.nan)
            if has_data:
                series[key] = vals

        if not series:
            fig, ax = plt.subplots(figsize=(_FIG_W, 3.8))
            ax.text(0.5, 0.5, "Sin campos numericos en la encuesta",
                    ha="center", va="center", transform=ax.transAxes, color=HEX_MUTED)
            apply_chart_style(ax)
            fig.tight_layout(pad=1.2)
            return fig_to_bytes(fig)

        fig, ax = plt.subplots(figsize=(_FIG_W, 3.8))
        for i, (key, vals) in enumerate(series.items()):
            color = _SURVEY_COLORS[i % len(_SURVEY_COLORS)]
            label = field_labels.get(key, key)
            ax.plot(all_dates, vals, color=color, linewidth=1.8,
                    marker="o", markersize=2.5, label=safe(label), zorder=4)

        ax.set_ylabel("Puntuacion", labelpad=6)
        ax.set_title("Puntuaciones de la encuesta de bienestar", pad=8)
        ax.legend(loc="upper left", ncol=2)
        apply_chart_style(ax)
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
        ax.xaxis.set_major_locator(mdates.AutoDateLocator())
        plt.setp(ax.xaxis.get_majorticklabels(), rotation=40, ha="right")
        fig.tight_layout(pad=1.2)
        return fig_to_bytes(fig)


def _chart_metrics_evolution(entries, field_labels: dict[str, str], days: int = 14) -> bytes:
    """Small multiples: evolución de cada medible de la encuesta en los últimos N días."""
    cutoff = date.today() - timedelta(days=days)
    recent = [e for e in entries if e.date >= cutoff]
    keys = list(field_labels.keys())
    if not keys:
        keys = ["fatigue"]

    nrows = (len(keys) + 1) // 2
    fig, axes = plt.subplots(nrows, 2, figsize=(_FIG_W, 1.5 * nrows), squeeze=False)

    for idx, key in enumerate(keys):
        ax = axes[idx // 2][idx % 2]
        pts = []
        for e in recent:
            v = e.values.get(key)
            if v is None:
                continue
            try:
                pts.append((e.date, float(v)))
            except (TypeError, ValueError):
                continue
        label = safe(field_labels.get(key, key))
        if pts:
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            color = _SURVEY_COLORS[idx % len(_SURVEY_COLORS)]
            ax.plot(xs, ys, color=color, linewidth=1.6, marker="o", markersize=3, zorder=4)
            ax.fill_between(xs, ys, color=color, alpha=0.08, zorder=3)
            avg = sum(ys) / len(ys)
            ax.axhline(avg, color=HEX_MUTED, linewidth=0.8, linestyle="--", alpha=0.7, zorder=2)
            ax.text(xs[-1], avg, f" {avg:.1f}", color=HEX_MUTED, fontsize=6.5, va="bottom")
        else:
            ax.text(0.5, 0.5, "Sin datos", ha="center", va="center", transform=ax.transAxes, color=HEX_MUTED, fontsize=8)
        ax.set_title(label, fontsize=8.5, pad=4)
        ax.set_ylim(0.5, 10.5)
        ax.set_yticks([1, 5, 10])
        apply_chart_style(ax)
        ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
        ax.xaxis.set_major_locator(mdates.DayLocator(interval=max(1, days // 7)))
        plt.setp(ax.xaxis.get_majorticklabels(), rotation=35, ha="right", fontsize=6.5)

    # Apagar ejes sobrantes si el número de medibles es impar
    for j in range(len(keys), nrows * 2):
        axes[j // 2][j % 2].set_visible(False)

    fig.suptitle(f"Evolucion de cada medible · ultimos {days} dias", fontsize=10, fontweight="bold", y=1.0)
    fig.tight_layout(pad=1.0, rect=(0, 0, 1, 0.97))
    return fig_to_bytes(fig)


async def generate(
    db: AsyncSession,
    user_id: int,
    days: int,
    user_name: str,
) -> bytes:
    since   = date.today() - timedelta(days=days)
    period_str = (
        f"Ultimos {days} dias  "
        f"({since.strftime('%d %b %Y')} – {date.today().strftime('%d %b %Y')})"
    )
    pdf = ReportPDF("Bienestar y Peso", user_name, period_str)
    pdf.add_page()

    weight_entries   = await _all_weight_entries(db, user_id, since)
    wellness_entries = await _all_wellness_entries(db, user_id, since)
    field_labels     = await _get_field_labels(db, user_id)

    # ── Weight section ─────────────────────────────────────────────────────
    pdf.section_header("Peso corporal")
    if weight_entries:
        weights = [float(e.weight_kg) for e in weight_entries]
        min_w, max_w = min(weights), max(weights)
        avg_w    = sum(weights) / len(weights)
        latest_w = weights[-1]
        change   = latest_w - weights[0]
        change_s = f"{change:+.1f} kg"

        pdf.stat_row([
            ("Peso actual", _fmt_float(latest_w, 1), "kg"),
            ("Minimo",      _fmt_float(min_w, 1),    "kg"),
            ("Maximo",      _fmt_float(max_w, 1),    "kg"),
            ("Media",       _fmt_float(avg_w, 1),    "kg"),
            ("Variacion",   change_s,                f"vs dia {since.strftime('%d %b')}"),
        ])
        pdf.add_chart(_chart_weight(weight_entries), w=_CHART_W, h=_h(3.0))
    else:
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(*C_TEXT)
        pdf.cell(0, 8, "Sin registros de peso en el periodo seleccionado.", ln=True)
    pdf.ln(2)

    # ── Wellness survey section ────────────────────────────────────────────
    pdf.section_header("Encuesta de bienestar")
    if wellness_entries:
        # Averages per field
        totals: dict[str, list] = {}
        for entry in wellness_entries:
            for key in field_labels:
                val = entry.values.get(key)
                if val is None:
                    continue
                try:
                    fval = float(val)
                except (ValueError, TypeError):
                    continue
                totals.setdefault(key, []).append(fval)

        stat_items = []
        for key, label in list(field_labels.items())[:5]:
            vals = totals.get(key, [])
            avg  = round(sum(vals) / len(vals), 1) if vals else None
            stat_items.append((safe(label), _fmt_float(avg, 1), "media"))

        if stat_items:
            pdf.stat_row(stat_items)

        pdf.add_chart(_chart_survey_scores(wellness_entries, field_labels),
                      w=_CHART_W, h=_h(3.8))

        # History table (last 20 entries)
        pdf.add_page()
        pdf.section_header("Historial de encuestas")
        field_keys = list(field_labels.keys())[:6]
        field_hdrs = [safe(field_labels[k])[:10] for k in field_keys]
        col_w_data = 25 if len(field_keys) <= 5 else 20
        col_widths = [25] + [col_w_data] * len(field_keys)

        table_rows = []
        for entry in reversed(wellness_entries[-30:]):
            row = [str(entry.date)]
            for k in field_keys:
                v = entry.values.get(k)
                row.append(str(v) if v is not None else "—")
            table_rows.append(row)

        pdf.simple_table(
            ["Fecha"] + field_hdrs,
            table_rows,
            col_widths,
        )
    else:
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(*C_TEXT)
        pdf.cell(0, 8, "Sin encuestas completadas en el periodo seleccionado.", ln=True)

    # ── Evolución de cada medible (últimos 14 días) ────────────────────────
    if wellness_entries:
        pdf.add_page()
        pdf.section_header("Evolucion de cada medible (14 dias)")
        pdf.add_chart(
            _chart_metrics_evolution(wellness_entries, field_labels, days=14),
            w=_CHART_W,
            h=_h(1.5 * ((len(field_labels) + 1) // 2)),
        )

    return bytes(pdf.output())
