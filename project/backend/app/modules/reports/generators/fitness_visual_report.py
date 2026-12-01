"""Visual template variant of the fitness/form PDF report."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from collections import defaultdict
from statistics import median

import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import numpy as np
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.athletes.models import AthleteProfile
from app.modules.form.repository import list_form_records_since
from app.modules.integrations.repository import (
    list_activities_for_report,
    get_weekly_training_summary,
)
from app.modules.reports.utils import (
    C_TEXT, C_BG, C_BORDER, C_WHITE, C_PRIMARY, C_TEAL, C_RED, C_GREEN,
    C_AMBER, C_MUTED, C_PURPLE,
    HEX_PRIMARY, HEX_TEAL, HEX_RED, HEX_GREEN, HEX_AMBER, HEX_MUTED,
    HEX_TEXT, HEX_BORDER, HEX_BG,
    ReportPDF, apply_chart_style, fig_to_bytes, safe,
)
from app.modules.wellness.models import WeightEntry

_FIG_W = 9.2   # inches — full-width figure
_CHART_W = 172  # mm
_TARGET_EVENT_DATE = date(2026, 9, 20)


def _h(fig_h_in: float) -> float:
    return round(_CHART_W * fig_h_in / _FIG_W, 1)


def _fmt(v, decimals: int = 1, suffix: str = "") -> str:
    if v is None:
        return "—"
    return f"{float(v):.{decimals}f}{suffix}"


def _hms(seconds: int | None) -> str:
    if not seconds:
        return "—"
    h, rem = divmod(int(seconds), 3600)
    m = rem // 60
    return f"{h}h{m:02d}"


def _round5(v: float | None) -> int | None:
    if v is None:
        return None
    return int(round(v / 5.0) * 5)


def _age_from_birth_date(birth_date: date | None) -> int | None:
    if birth_date is None:
        return None
    today = date.today()
    return today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))


async def _latest_weight(db: AsyncSession, user_id: int) -> float | None:
    result = await db.execute(
        select(WeightEntry)
        .where(WeightEntry.user_id == user_id)
        .order_by(WeightEntry.date.desc())
        .limit(1)
    )
    row = result.scalars().first()
    return float(row.weight_kg) if row and row.weight_kg is not None else None


async def _profile_meta(db: AsyncSession, user_id: int) -> tuple[int | None, float | None]:
    profile = await db.scalar(select(AthleteProfile).where(AthleteProfile.user_id == user_id))
    age = _age_from_birth_date(profile.birth_date) if profile else None
    weight = await _latest_weight(db, user_id)
    return age, weight


def _estimate_ftp(activities) -> int | None:
    refs = []
    for a in activities:
        if a.normalized_power_watts and a.intensity_factor and float(a.intensity_factor) > 0.5:
            refs.append(float(a.normalized_power_watts) / float(a.intensity_factor))
    return _round5(median(refs)) if refs else None


def _ftp_weekly_estimates(activities) -> list[dict]:
    by_week = defaultdict(list)
    for a in activities:
        if not (a.normalized_power_watts and a.intensity_factor and a.moving_time_seconds):
            continue
        iff = float(a.intensity_factor)
        if iff < 0.7 or iff > 1.05 or a.moving_time_seconds < 3600:
            continue
        est = float(a.normalized_power_watts) / iff
        if est < 120 or est > 450:
            continue
        week_start = a.date - timedelta(days=a.date.weekday())
        by_week[week_start].append(est)
    rows = []
    for week_start in sorted(by_week.keys()):
        vals = by_week[week_start]
        rows.append({"week_start": week_start, "ftp": median(vals), "samples": len(vals)})
    return rows


def _ftp_from_high_if_sessions(high_if) -> tuple[int | None, int | None, int | None, str]:
    if not high_if:
        return None, None, None, "Sin sesiones largas con IF alto para estimar FTP."
    conservative = []
    probable_low = []
    probable_high = []
    for a in high_if:
        if not a.normalized_power_watts:
            continue
        npw = float(a.normalized_power_watts)
        conservative.append(npw / 0.88)
        probable_low.append(npw / 0.85)
        probable_high.append(npw / 0.83)
    if not conservative:
        return None, None, None, "No hay suficientes datos de NP para estimar FTP."
    ftp_conservative = _round5(median(conservative))
    ftp_low = _round5(median(probable_low))
    ftp_high = _round5(median(probable_high))
    rationale = (
        f"Estimacion basada en {len(conservative)} sesiones >2h con IF >0.85. "
        f"Para que esas sesiones quedasen en un IF mas realista de 0.83-0.88, "
        f"el FTP deberia situarse aproximadamente entre {ftp_low}W y {ftp_high}W. "
        f"Como propuesta conservadora para actualizar zonas: {ftp_conservative}W."
    )
    return ftp_conservative, ftp_low, ftp_high, rationale


def _score_overtraining_recent(tsb_v, avg_hrv, avg_rhr, recent_tsb: list[float]) -> tuple[str, str]:
    if tsb_v is not None and tsb_v >= 5 and (avg_hrv is None or avg_hrv >= 50) and (avg_rhr is None or avg_rhr <= 55):
        return "BAJO", "Estado agudo favorable: TSB positivo y biomarcadores estables"
    recent_danger_days = sum(1 for t in recent_tsb if t < -25)
    recent_min = min(recent_tsb) if recent_tsb else None
    if (tsb_v is not None and tsb_v < -20) or recent_danger_days >= 5 or (avg_hrv is not None and avg_hrv < 40) or (avg_rhr is not None and avg_rhr > 58):
        return "ALTO", f"Riesgo agudo alto. TSB reciente minimo {_fmt(recent_min)} con {recent_danger_days} dias < -25"
    if (tsb_v is not None and tsb_v < -10) or recent_danger_days >= 2 or (avg_hrv is not None and avg_hrv < 45) or (avg_rhr is not None and avg_rhr > 55):
        return "MODERADO", f"Vigilar carga reciente. TSB reciente minimo {_fmt(recent_min)} con {recent_danger_days} dias < -25"
    if tsb_v is not None and tsb_v < 0:
        return "BAJO-MOD", "Fatiga funcional presente pero sin marcadores de alarma"
    return "BAJO", "Sin indicadores agudos de sobrecarga"


class FitnessVisualPDF(ReportPDF):
    def __init__(self, user_name: str, athlete_line: str, report_line: str):
        super().__init__("Informe de Estado de Forma Ciclista", user_name, "")
        self._athlete_line = safe(athlete_line)
        self._report_line = safe(report_line)
        self._generated_visual = datetime.now().strftime("%d/%m/%Y %H:%M")

    def header(self):
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*C_TEXT)
        self.cell(0, 5, safe(f"Informe Estado de Forma - {self._user_name} | {date.today().strftime('%d/%m/%Y')}"), ln=True)
        self.set_font("Helvetica", "B", 16)
        self.cell(0, 8, safe("Informe de Estado de Forma Ciclista"), ln=True)
        self.set_font("Helvetica", "", 9)
        self.set_text_color(*C_MUTED)
        self.cell(0, 5, self._athlete_line, ln=True)
        self.cell(0, 5, self._report_line, ln=True)
        self.ln(2)

    def footer(self):
        self.set_y(-12)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*C_MUTED)
        self.cell(0, 5, safe(f"Datos: Intervals.icu | Generado: {self._generated_visual} | Pag {self.page_no()}"), align="C")


def _score_ctl(ctl: float | None) -> tuple[str, str]:
    if ctl is None:
        return "—", "Sin datos"
    if ctl >= 80:
        return "10/10", f"CTL {ctl:.0f} — nivel excepcional"
    if ctl >= 65:
        return "8/10", f"CTL {ctl:.0f} — nivel alto, buena base aerobica"
    if ctl >= 50:
        return "6/10", f"CTL {ctl:.0f} — nivel medio, margen de mejora"
    if ctl >= 35:
        return "4/10", f"CTL {ctl:.0f} — nivel bajo, base en construccion"
    return "2/10", f"CTL {ctl:.0f} — nivel muy bajo"


def _score_recovery(tsb, hrv, rhr) -> tuple[str, str]:
    pts = 0
    notes = []
    if tsb is not None:
        if -10 <= tsb <= 15:
            pts += 3
            notes.append(f"TSB {tsb:.1f} OK")
        elif tsb > 15:
            pts += 2
            notes.append(f"TSB {tsb:.1f} muy fresco")
        else:
            pts += 1
            notes.append(f"TSB {tsb:.1f} fatigado")
    if hrv is not None:
        if hrv >= 55:
            pts += 4
            notes.append(f"HRV {hrv:.0f}ms excelente")
        elif hrv >= 40:
            pts += 3
            notes.append(f"HRV {hrv:.0f}ms buena")
        else:
            pts += 1
            notes.append(f"HRV {hrv:.0f}ms baja")
    if rhr is not None:
        if rhr <= 50:
            pts += 3
            notes.append(f"FC reposo {rhr} bpm baja")
        elif rhr <= 58:
            pts += 2
            notes.append(f"FC reposo {rhr} bpm normal")
        else:
            pts += 1
            notes.append(f"FC reposo {rhr} bpm elevada")
    total = min(10, pts)
    return f"{total}/10", " · ".join(notes) if notes else "—"


def _score_aerobic(ef_monthly: list[float]) -> tuple[str, str]:
    if len(ef_monthly) < 2:
        return "—", "Insuficientes datos para EF"
    delta = (ef_monthly[-1] - ef_monthly[0]) / ef_monthly[0] * 100
    if delta >= 5:
        return "9/10", f"EF +{delta:.1f}% — mejora aerobica sostenida"
    if delta >= 2:
        return "7/10", f"EF +{delta:.1f}% — tendencia positiva"
    if delta >= 0:
        return "5/10", f"EF {delta:+.1f}% — estable"
    return "3/10", f"EF {delta:.1f}% — tendencia negativa"


def _score_overtraining(tsb_history: list[float]) -> tuple[str, str]:
    danger_days = sum(1 for t in tsb_history if t is not None and t < -25)
    if danger_days == 0:
        return "BAJO", "Sin episodios de TSB < -25"
    if danger_days <= 3:
        return "BAJO-MOD", f"{danger_days} dias con TSB < -25"
    if danger_days <= 7:
        return "MODERADO", f"{danger_days} dias con TSB < -25 — vigilar"
    return "ALTO", f"{danger_days} dias con TSB < -25 — ajustar carga"


# ── Charts ─────────────────────────────────────────────────────────────────────

def _rc():
    return {
        "font.family": "DejaVu Sans",
        "font.size": 8.5,
        "axes.titlesize": 10,
        "axes.titleweight": "bold",
        "axes.labelsize": 8,
        "xtick.labelsize": 7.5,
        "ytick.labelsize": 7.5,
        "legend.fontsize": 7.5,
        "legend.framealpha": 0.85,
    }


def _fmt_xaxis(ax):
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    ax.xaxis.set_major_locator(mdates.AutoDateLocator())
    plt.setp(ax.xaxis.get_majorticklabels(), rotation=35, ha="right")


def _chart_pmc_dual(records) -> bytes:
    """Two-subplot PMC: top = CTL/ATL lines, bottom = TSB bars."""
    with plt.rc_context(_rc()):
        dates = [r.date for r in records]
        ctl   = [float(r.ctl) if r.ctl is not None else np.nan for r in records]
        atl   = [float(r.atl) if r.atl is not None else np.nan for r in records]
        tsb   = [float(r.tsb) if r.tsb is not None else np.nan for r in records]

        fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(_FIG_W, 5.6),
                                        gridspec_kw={"height_ratios": [3, 2]})
        fig.suptitle("Performance Management Chart (PMC)", fontsize=11,
                     fontweight="bold", color=HEX_TEXT)

        # Top: CTL + ATL
        ax1.plot(dates, ctl, color=HEX_PRIMARY, linewidth=2.2, label="CTL (Fitness)", zorder=4)
        ax1.plot(dates, atl, color=HEX_RED,     linewidth=1.8, label="ATL (Fatiga)",  zorder=4)
        ax1.set_ylabel("Carga (TSS/dia)", color=HEX_TEXT, labelpad=4)
        ax1.legend(loc="upper left")
        apply_chart_style(ax1)
        _fmt_xaxis(ax1)

        # Bottom: TSB bars green/red
        tsb_arr = np.array(tsb, dtype=float)
        colors = [HEX_GREEN if v >= 0 else HEX_RED for v in tsb_arr]
        ax2.bar(dates, tsb_arr, color=colors, alpha=0.80, width=1.0, zorder=3)
        ax2.axhline(0,    color=HEX_TEXT,   linewidth=0.8, zorder=4)
        ax2.axhline(5,    color=HEX_GREEN,  linewidth=0.7, linestyle="--", zorder=4)
        ax2.axhline(-20,  color=HEX_RED,    linewidth=0.7, linestyle="--", zorder=4)
        ax2.set_ylabel("TSB (Forma)", color=HEX_TEXT, labelpad=4)
        apply_chart_style(ax2)
        _fmt_xaxis(ax2)

        fig.tight_layout(pad=1.0, rect=[0, 0, 1, 0.96])
        return fig_to_bytes(fig)


def _chart_weekly_tss(weeks_data: list[dict]) -> bytes:
    """Weekly TSS bar chart with target line."""
    with plt.rc_context(_rc()):
        labels = [str(w["week_start"])[5:] for w in weeks_data]
        values = [float(w["total_tss"]) for w in weeks_data]
        avg_tss = sum(values) / len(values) if values else 0

        fig, ax = plt.subplots(figsize=(_FIG_W, 3.2))
        colors = [HEX_RED if v > 700 else HEX_PRIMARY for v in values]
        ax.bar(range(len(labels)), values, color=colors, alpha=0.80, zorder=3)
        ax.axhline(avg_tss, color=HEX_AMBER, linewidth=1.2,
                   linestyle="--", label=f"Media {avg_tss:.0f} TSS", zorder=4)
        ax.axhline(700, color=HEX_RED, linewidth=0.8,
                   linestyle=":", label="Limite 700 TSS", zorder=4)
        ax.set_xticks(range(len(labels)))
        ax.set_xticklabels(labels, rotation=35, ha="right", fontsize=7)
        ax.set_ylabel("TSS semanal")
        ax.set_title("Carga semanal (TSS) — ultimos 90 dias")
        ax.legend(loc="upper right")
        for i, v in enumerate(values):
            if v > 10:
                ax.text(i, v + 5, f"{int(v)}", ha="center", va="bottom",
                        fontsize=6.5, color=HEX_TEXT)
        apply_chart_style(ax)
        fig.tight_layout(pad=1.0)
        return fig_to_bytes(fig)


def _chart_ftp_evolution(ftp_weekly: list[dict], ftp_proposed: int | None, ftp_low: int | None, ftp_high: int | None) -> bytes:
    with plt.rc_context(_rc()):
        fig, ax = plt.subplots(figsize=(_FIG_W, 3.2))
        if not ftp_weekly:
            ax.text(0.5, 0.5, "Sin datos suficientes para evolucion FTP", ha="center", va="center", color=HEX_MUTED)
            ax.axis("off")
            return fig_to_bytes(fig)
        labels = [str(r["week_start"])[5:] for r in ftp_weekly[-8:]]
        values = [float(r["ftp"]) for r in ftp_weekly[-8:]]
        x = np.arange(len(labels))
        ax.plot(x, values, color=HEX_PRIMARY, linewidth=2.4, marker="o", markersize=4, label="FTP estimado semanal")
        if ftp_proposed is not None:
            ax.axhline(ftp_proposed, color=HEX_RED, linewidth=1.2, linestyle="--", label=f"FTP propuesto {ftp_proposed}W")
        if ftp_low is not None and ftp_high is not None:
            ax.fill_between(x, ftp_low, ftp_high, color=HEX_AMBER, alpha=0.15, label=f"Rango probable {ftp_low}-{ftp_high}W")
        for xi, v in zip(x, values):
            ax.text(xi, v + 1.5, f"{v:.0f}", ha="center", va="bottom", fontsize=7, color=HEX_TEXT)
        ax.set_xticks(x)
        ax.set_xticklabels(labels, rotation=35, ha="right")
        ax.set_ylabel("FTP estimado (W)")
        ax.set_title("Evolucion FTP estimado")
        ax.legend(loc="upper left")
        apply_chart_style(ax)
        fig.tight_layout(pad=1.0)
        return fig_to_bytes(fig)


def _chart_hrv_rhr(records) -> bytes:
    """HRV and Resting HR dual-axis trend."""
    with plt.rc_context(_rc()):
        rec_hrv = [r for r in records if r.hrv is not None]
        rec_rhr = [r for r in records if r.resting_hr is not None]

        fig, ax1 = plt.subplots(figsize=(_FIG_W, 3.4))
        ax1.set_title("HRV y Frecuencia Cardiaca en Reposo (90 dias)", pad=8)

        handles, labels_leg = [], []
        if rec_hrv:
            line, = ax1.plot(
                [r.date for r in rec_hrv],
                [float(r.hrv) for r in rec_hrv],
                color="#7C3AED", linewidth=2, marker="o", markersize=2.5,
                label="HRV (ms)",
            )
            handles.append(line); labels_leg.append("HRV (ms)")
        ax1.set_ylabel("HRV (ms)", color="#7C3AED", labelpad=4)
        ax1.tick_params(axis="y", colors="#7C3AED")
        apply_chart_style(ax1)

        if rec_rhr:
            ax2 = ax1.twinx()
            line2, = ax2.plot(
                [r.date for r in rec_rhr],
                [r.resting_hr for r in rec_rhr],
                color=HEX_RED, linewidth=1.8, marker="o", markersize=2.5,
                label="FC reposo (bpm)",
            )
            ax2.set_ylabel("FC reposo (bpm)", color=HEX_RED, labelpad=4)
            ax2.tick_params(axis="y", colors=HEX_RED)
            ax2.set_facecolor("none"); ax2.grid(False)
            handles.append(line2); labels_leg.append("FC reposo (bpm)")

        ax1.legend(handles, labels_leg, loc="upper right")
        _fmt_xaxis(ax1)
        fig.tight_layout(pad=1.0)
        return fig_to_bytes(fig)


def _chart_ef_monthly(months: list[str], ef_vals: list[float]) -> bytes:
    """EF monthly bar chart with trend line."""
    with plt.rc_context(_rc()):
        x = range(len(months))
        colors = [HEX_PRIMARY, "#0D9488", "#059669", HEX_AMBER, "#7C3AED"]

        fig, ax = plt.subplots(figsize=(_FIG_W, 3.0))
        bars = ax.bar(x, ef_vals, color=[colors[i % len(colors)] for i in x],
                      alpha=0.80, zorder=3)
        if len(ef_vals) >= 2:
            z = np.polyfit(range(len(ef_vals)), ef_vals, 1)
            p = np.poly1d(z)
            ax.plot(x, [p(i) for i in x], color=HEX_RED, linewidth=1.5,
                    linestyle="--", label="Tendencia", zorder=4)
        for bar, v in zip(bars, ef_vals):
            ax.text(bar.get_x() + bar.get_width() / 2, v + 0.002,
                    f"{v:.3f}", ha="center", va="bottom", fontsize=7.5, color=HEX_TEXT)
        ax.set_xticks(list(x))
        ax.set_xticklabels(months)
        ax.set_ylabel("Efficiency Factor (NP / FC media)")
        ax.set_title("Progresion EF mensual")
        ax.legend(loc="lower right")
        apply_chart_style(ax)
        fig.tight_layout(pad=1.0)
        return fig_to_bytes(fig)


def _chart_tsb_danger(records) -> bytes:
    """TSB history highlighting danger zone (<-25)."""
    with plt.rc_context(_rc()):
        dates = [r.date for r in records]
        tsb   = [float(r.tsb) if r.tsb is not None else np.nan for r in records]
        tsb_arr = np.array(tsb, dtype=float)

        fig, ax = plt.subplots(figsize=(_FIG_W, 3.0))
        ax.plot(dates, tsb_arr, color=HEX_TEAL, linewidth=1.5, zorder=4)
        ax.fill_between(dates, tsb_arr, -25,
                        where=tsb_arr < -25,
                        color=HEX_RED, alpha=0.35, label="Zona peligro (<-25)", zorder=3)
        ax.fill_between(dates, tsb_arr, 0,
                        where=(tsb_arr >= -10) & (tsb_arr <= 5),
                        color=HEX_GREEN, alpha=0.20, label="Zona optima", zorder=2)
        ax.axhline(-25, color=HEX_RED,   linewidth=0.9, linestyle="--")
        ax.axhline(0,   color=HEX_TEXT,  linewidth=0.7)
        ax.axhline(5,   color=HEX_GREEN, linewidth=0.7, linestyle="--")
        ax.set_ylabel("TSB")
        ax.set_title("Historial TSB — Zonas de peligro y optima")
        ax.legend(loc="upper right")
        apply_chart_style(ax)
        _fmt_xaxis(ax)
        fig.tight_layout(pad=1.0)
        return fig_to_bytes(fig)


def _chart_durability(activities) -> bytes:
    """Scatter: duration vs kJ for all activities."""
    with plt.rc_context(_rc()):
        hrs = []
        kjs = []
        ifs = []
        for a in activities:
            if a.moving_time_seconds and a.kilojoules:
                hrs.append(a.moving_time_seconds / 3600)
                kjs.append(float(a.kilojoules))
                ifs.append(float(a.intensity_factor) if a.intensity_factor else 0.75)

        fig, ax = plt.subplots(figsize=(_FIG_W, 3.2))
        if hrs:
            scatter = ax.scatter(hrs, kjs, c=ifs, cmap="RdYlGn_r",
                                 vmin=0.6, vmax=1.05,
                                 s=28, alpha=0.75, zorder=4)
            cbar = plt.colorbar(scatter, ax=ax, pad=0.02)
            cbar.set_label("IF", fontsize=7)
            cbar.ax.tick_params(labelsize=7)
        ax.axvline(4, color=HEX_AMBER, linewidth=0.8, linestyle="--",
                   label="4h objetivo fondo")
        ax.set_xlabel("Duracion (horas)")
        ax.set_ylabel("Gasto energetico (kJ)")
        ax.set_title("Durabilidad — Duracion vs kJ (todos los entrenos)")
        ax.legend(loc="upper left", fontsize=7)
        apply_chart_style(ax)
        fig.tight_layout(pad=1.0)
        return fig_to_bytes(fig)


# ── Report helpers ──────────────────────────────────────────────────────────────

def _compute_ef_monthly(activities) -> tuple[list[str], list[float]]:
    """Return (month_labels, mean_EF_per_month) for months that have EF data."""
    by_month: dict[str, list[float]] = defaultdict(list)
    for a in activities:
        if a.efficiency_factor and float(a.efficiency_factor) > 0.5:
            key = str(a.date)[:7]  # YYYY-MM
            by_month[key].append(float(a.efficiency_factor))
    if not by_month:
        return [], []
    sorted_months = sorted(by_month.keys())
    labels = [m[5:] for m in sorted_months]  # MM
    vals   = [round(sum(by_month[m]) / len(by_month[m]), 4) for m in sorted_months]
    return labels, vals


def _top_sessions(activities, n: int = 10):
    """Return n longest sessions (by moving_time_seconds)."""
    return sorted(
        [a for a in activities if a.moving_time_seconds],
        key=lambda a: a.moving_time_seconds,
        reverse=True,
    )[:n]


def _high_if_sessions(activities):
    """Sessions with IF > 0.85 and duration > 2h."""
    return sorted(
        [
            a for a in activities
            if a.intensity_factor and float(a.intensity_factor) > 0.85
            and a.moving_time_seconds and a.moving_time_seconds > 7200
        ],
        key=lambda a: a.date,
        reverse=True,
    )


def _weekly_trend(records_asc, n: int = 4) -> list[dict]:
    """Group form records into ISO weeks, return last n weeks with aggregates."""
    from collections import OrderedDict
    by_week: dict[str, list] = defaultdict(list)
    for r in records_asc:
        week_key = str(r.date - timedelta(days=r.date.weekday()))
        by_week[week_key].append(r)
    sorted_weeks = sorted(by_week.keys())[-n:]
    result = []
    for wk in sorted_weeks:
        recs = by_week[wk]
        last = recs[-1]
        tss_sum = 0.0  # not in form records — placeholder
        result.append({
            "week": wk,
            "ctl":  float(last.ctl)  if last.ctl  is not None else None,
            "atl":  float(last.atl)  if last.atl  is not None else None,
            "tsb":  float(last.tsb)  if last.tsb  is not None else None,
        })
    return result


# ── Main generator ─────────────────────────────────────────────────────────────

async def generate(
    db: AsyncSession,
    user_id: int,
    days: int,
    user_name: str,
) -> bytes:
    since = date.today() - timedelta(days=days)
    records = await list_form_records_since(db, user_id, since)
    records_asc = sorted(records, key=lambda r: r.date)

    activities = await list_activities_for_report(db, user_id, since)
    weeks_data  = await get_weekly_training_summary(db, user_id, weeks=days // 7 or 13)

    age, weight = await _profile_meta(db, user_id)
    ftp_ref = _estimate_ftp(activities)
    ftp_weekly = _ftp_weekly_estimates(activities)
    days_to_event = (_TARGET_EVENT_DATE - date.today()).days
    athlete_line = f"Atleta: {user_name}"
    if age is not None:
        athlete_line += f" | {age} anos"
    if weight is not None:
        athlete_line += f" | {weight:.0f} kg"
    if ftp_ref is not None:
        athlete_line += f" | FTP: {ftp_ref}W"
    athlete_line += f" | Objetivo: {_TARGET_EVENT_DATE.strftime('%d/%m/%Y')}"
    report_line = (
        f"Fecha informe: {date.today().strftime('%d/%m/%Y')} | "
        f"Ventana analizada: {since.strftime('%d/%m/%Y')} - {date.today().strftime('%d/%m/%Y')} | "
        f"Faltan {days_to_event} dias para el objetivo"
    )
    pdf = FitnessVisualPDF(user_name, athlete_line, report_line)

    if not records_asc:
        pdf.add_page()
        pdf.set_font("Helvetica", "", 10)
        pdf.set_text_color(*C_TEXT)
        pdf.cell(
            0, 10,
            "Sin datos de forma para el periodo seleccionado. "
            "Conecta Intervals.icu para sincronizar metricas de fitness.",
            ln=True,
        )
        return bytes(pdf.output())

    # ── Pre-compute key values ────────────────────────────────────────────────
    latest  = records_asc[-1]
    last7   = records_asc[-7:]
    hrv_vals = [float(r.hrv) for r in last7 if r.hrv is not None]
    rhr_vals = [r.resting_hr for r in last7 if r.resting_hr is not None]
    avg_hrv  = round(sum(hrv_vals) / len(hrv_vals), 1) if hrv_vals else None
    avg_rhr  = round(sum(rhr_vals) / len(rhr_vals)) if rhr_vals else None

    ctl_v = float(latest.ctl)  if latest.ctl  is not None else None
    atl_v = float(latest.atl)  if latest.atl  is not None else None
    tsb_v = float(latest.tsb)  if latest.tsb  is not None else None

    tsb_history = [float(r.tsb) for r in records_asc if r.tsb is not None]
    recent_tsb = tsb_history[-14:]

    ef_months, ef_vals = _compute_ef_monthly(activities)
    top10     = _top_sessions(activities, 10)
    high_if   = _high_if_sessions(activities)
    ftp_proposed, ftp_low, ftp_high, ftp_rationale = _ftp_from_high_if_sessions(high_if)
    form_weeks = _weekly_trend(records_asc, 4)

    # Scores
    score_ctl,       note_ctl       = _score_ctl(ctl_v)
    score_rec,       note_rec       = _score_recovery(tsb_v, avg_hrv, avg_rhr)
    score_aero,      note_aero      = _score_aerobic(ef_vals)
    risk_label,      note_risk      = _score_overtraining_recent(tsb_v, avg_hrv, avg_rhr, recent_tsb)

    max_dur_act = top10[0] if top10 else None
    dur_note = (
        f"Max {_hms(max_dur_act.moving_time_seconds)} / "
        f"{int(max_dur_act.kilojoules or 0)} kJ"
        if max_dur_act else "Sin datos"
    )

    if_note = (
        f"{len(high_if)} sesiones >2h con IF >0.85 — riesgo ritmo alto"
        if high_if else "IF controlado en sesiones largas"
    )

    # TSB state
    if tsb_v is None:
        tsb_estado = "Sin datos"
    elif tsb_v > 10:
        tsb_estado = "FRESCO - Optimo"
    elif tsb_v >= 0:
        tsb_estado = "EQUILIBRADO"
    elif tsb_v >= -20:
        tsb_estado = "CARGA ACTIVA"
    else:
        tsb_estado = "SOBRECARGADO"

    # ── PAGE 1: Resumen ejecutivo ─────────────────────────────────────────────
    pdf.add_page()
    pdf.section_header("1. Resumen Ejecutivo")

    # Big status banner
    pdf.set_fill_color(*C_PRIMARY)
    pdf.set_text_color(*C_WHITE)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(
        0, 10,
        safe(f"CTL {_fmt(ctl_v)} | ATL {_fmt(atl_v)} | TSB {_fmt(tsb_v)} | Estado: {tsb_estado}"),
        ln=True, fill=True,
    )
    pdf.ln(3)

    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(*C_TEXT)
    summary_text = (
        f"{user_name} se encuentra en un estado de forma "
        f"{'EXCELENTE' if ctl_v is not None and ctl_v >= 70 else 'SOLIDO' if ctl_v is not None and ctl_v >= 55 else 'INTERMEDIO'} "
        f"para la ventana analizada. Con un CTL de {_fmt(ctl_v)} (fitness), "
        f"y un TSB de {_fmt(tsb_v)} indica que "
        f"{'esta fresco y listo para rendir' if tsb_v is not None and tsb_v >= 5 else 'puede seguir cargando con control' if tsb_v is not None and tsb_v >= -10 else 'conviene priorizar recuperacion'}"
        f"."
    )
    pdf.multi_cell(180, 5, safe(summary_text))
    pdf.ln(2)

    # Key stat cards
    pdf.stat_row([
        ("CTL (Fitness)",    _fmt(ctl_v),  "TSS/dia"),
        ("ATL (Fatiga)",     _fmt(atl_v),  "TSS/dia"),
        ("TSB (Forma)",      _fmt(tsb_v),  "puntos"),
        ("HRV (7d media)",   _fmt(avg_hrv, 1), "ms"),
        ("FC reposo 7d",     str(avg_rhr) if avg_rhr else "—", "bpm"),
    ])

    pdf.ln(2)
    pdf.section_header("Evaluacion por areas")

    area_rows = [
        ["Fitness (CTL)",         score_ctl,   note_ctl],
        ["Recuperacion",          score_rec,   note_rec],
        ["Progresion aerobica",   score_aero,  note_aero],
        ["Durabilidad",           "7/10",      dur_note],
        ["Control ritmo",         "6/10",      if_note],
        ["Nutricion ruta",        "4/10",      "Sin datos de ingesta CHO en ruta"],
        ["Riesgo sobreentrenamiento", risk_label, note_risk],
    ]
    pdf.simple_table(
        ["Area", "Nota", "Comentario"],
        area_rows,
        col_widths=[50, 22, 108],
        alignments=["L", "C", "L"],
    )

    total_tss = sum(float(w["total_tss"]) for w in weeks_data)
    avg_weekly = total_tss / len(weeks_data) if weeks_data else 0
    readiness = 78 if ctl_v is not None and ctl_v >= 70 and tsb_v is not None and tsb_v >= 5 else 65 if ctl_v is not None and ctl_v >= 55 else 48
    pdf.ln(1)
    pdf.set_fill_color(*(C_GREEN if readiness >= 75 else C_AMBER if readiness >= 55 else C_RED))
    pdf.set_text_color(*C_WHITE)
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(0, 9, safe(f"PREPARACION OBJETIVO {_TARGET_EVENT_DATE.strftime('%d/%m/%Y')}: {readiness}% - {'EN CAMINO' if readiness >= 70 else 'MEJORABLE'}"), ln=True, fill=True)

    # ── PAGE 2: PMC Dual-subplot ──────────────────────────────────────────────
    pdf.add_page()
    pdf.section_header("2. Performance Management Chart (PMC)")
    pdf.add_chart(_chart_pmc_dual(records_asc), w=_CHART_W, h=_h(5.6))

    # Mini dashboard after chart
    pdf.ln(1)
    pdf.stat_row([
        ("CTL actual",   _fmt(ctl_v), "TSS/dia"),
        ("TSB actual",   _fmt(tsb_v), "puntos"),
        ("HRV actual",   _fmt(avg_hrv, 1), "ms"),
        ("FC reposo",    str(avg_rhr) if avg_rhr else "—", "bpm"),
    ])

    # ── PAGE 3: Analisis CTL/ATL/TSB ─────────────────────────────────────────
    pdf.add_page()
    pdf.section_header("3. Analisis CTL / ATL / TSB")

    # Current values table
    ctl_max = max((float(r.ctl) for r in records_asc if r.ctl), default=0.0)
    atl_max = max((float(r.atl) for r in records_asc if r.atl), default=0.0)
    tsb_min = min((float(r.tsb) for r in records_asc if r.tsb), default=0.0)

    metric_rows = [
        ["CTL (Fitness)",    _fmt(ctl_v),   ">60 fondo largo",   f"Pico del periodo: {ctl_max:.1f}"],
        ["ATL (Fatiga)",     _fmt(atl_v),   "60-90",             f"Pico del periodo: {atl_max:.1f}"],
        ["TSB (Forma)",      _fmt(tsb_v),   "-10 a +5",          f"Minimo del periodo: {tsb_min:.1f}"],
        ["HRV (7d media)",   _fmt(avg_hrv, 1), ">50 ms",         "Mayor = mejor recuperacion"],
        ["FC reposo 7d",     str(avg_rhr) if avg_rhr else "—", "<55 bpm", "Menor = mejor condicion cardiovascular"],
    ]
    pdf.simple_table(
        ["Metrica", "Actual", "Rango ideal", "Nota"],
        metric_rows,
        col_widths=[44, 26, 34, 76],
        alignments=["L", "C", "C", "L"],
    )

    # 4-week trend from form records
    pdf.ln(2)
    pdf.section_header("Tendencia ultimas 4 semanas (form records)")
    if form_weeks:
        trend_rows = [
            [
                w["week"],
                _fmt(w["ctl"]),
                _fmt(w["atl"]),
                _fmt(w["tsb"]),
                ("subiendo" if i > 0 and w["ctl"] and form_weeks[i-1]["ctl"] and w["ctl"] > form_weeks[i-1]["ctl"] else "bajando"),
            ]
            for i, w in enumerate(form_weeks)
        ]
        pdf.simple_table(
            ["Semana", "CTL", "ATL", "TSB", "Tendencia CTL"],
            trend_rows,
            col_widths=[40, 28, 28, 28, 56],
            alignments=["C"] * 5,
        )

    # Weekly TSS chart
    if weeks_data:
        pdf.ln(2)
        pdf.section_header("Carga semanal (TSS)")
        pdf.add_chart(_chart_weekly_tss(weeks_data), w=_CHART_W, h=_h(3.2))

    # ── PAGE 4: Evolucion FTP ────────────────────────────────────────────────
    pdf.add_page()
    pdf.section_header("4. Evolucion FTP")

    ftp_rows = []
    if ftp_weekly:
        base_ftp = ftp_weekly[0]["ftp"]
        for row in ftp_weekly[-8:]:
            delta = ((row["ftp"] - base_ftp) / base_ftp * 100) if base_ftp else 0
            ftp_rows.append([
                str(row["week_start"]),
                f"{row['ftp']:.0f} W",
                f"{delta:+.1f}%",
                str(row["samples"]),
            ])
    else:
        ftp_rows.append(["Sin datos", "-", "-", "0"])

    pdf.simple_table(
        ["Semana", "FTP estimado", "Cambio", "Muestras"],
        ftp_rows,
        col_widths=[44, 40, 36, 60],
        alignments=["C", "C", "C", "C"],
    )
    if ftp_proposed is not None:
        pdf.ln(1)
        pdf.set_fill_color(*C_PRIMARY)
        pdf.set_text_color(*C_WHITE)
        pdf.set_font("Helvetica", "B", 11)
        pdf.cell(
            0,
            9,
            safe(f"FTP PROPUESTO: {ftp_proposed}W  |  RANGO PROBABLE: {ftp_low}-{ftp_high}W"),
            ln=True,
            fill=True,
        )
    if ftp_weekly:
        current_ftp = ftp_weekly[-1]["ftp"]
        start_ftp = ftp_weekly[0]["ftp"]
        pdf.note_box(
            f"Evolucion FTP estimada: {start_ftp:.0f}W -> {current_ftp:.0f}W "
            f"({((current_ftp - start_ftp) / start_ftp * 100):+.1f}%) en la ventana analizada."
        )
        pdf.add_chart(_chart_ftp_evolution(ftp_weekly, ftp_proposed, ftp_low, ftp_high), w=_CHART_W, h=_h(3.2))
    if ftp_proposed is not None:
        pdf.note_box(
            f"Propuesta practica: actualizar temporalmente Intervals.icu a {ftp_proposed}W y revisar sensaciones durante 2 semanas. "
            f"Si las sesiones de umbral siguen resultando demasiado faciles o las largas siguen por encima de IF 0.85, re-evaluar hacia {ftp_high}W."
        )

    # ── PAGE 5: Analisis de actividades ──────────────────────────────────────
    pdf.add_page()
    pdf.section_header("5. Durabilidad — Top 10 sesiones por duracion")

    if top10:
        top_rows = [
            [
                str(a.date),
                _hms(a.moving_time_seconds),
                f"{(a.distance_meters or 0) / 1000:.0f} km" if a.distance_meters else "—",
                str(int(a.normalized_power_watts)) if a.normalized_power_watts else "—",
                str(int(a.avg_heart_rate)) if a.avg_heart_rate else "—",
                str(int(a.kilojoules)) if a.kilojoules else "—",
                _fmt(a.intensity_factor, 2) if a.intensity_factor else "—",
                _fmt(a.efficiency_factor, 2) if a.efficiency_factor else "—",
            ]
            for a in top10
        ]
        pdf.simple_table(
            ["Fecha", "Dur.", "km", "NP(W)", "FC", "kJ", "IF", "EF"],
            top_rows,
            col_widths=[25, 18, 18, 18, 15, 18, 16, 52],
            alignments=["C"] * 8,
        )
        if max_dur_act:
            pdf.note_box(
                f"Sesion mas larga: {_hms(max_dur_act.moving_time_seconds)} "
                f"({str(max_dur_act.date)}). "
                f"kJ maximo: {int(max_dur_act.kilojoules or 0)} kJ."
            )
    else:
        pdf.note_box("No hay actividades registradas en el periodo.")

    pdf.add_chart(_chart_durability(activities), w=_CHART_W, h=_h(3.2))

    # High-IF sessions
    if high_if:
        pdf.ln(2)
        pdf.section_header("Sesiones con IF > 0.85 y duracion > 2h")
        hi_rows = [
            [
                str(a.date),
                _hms(a.moving_time_seconds),
                str(int(a.normalized_power_watts)) if a.normalized_power_watts else "—",
                _fmt(a.intensity_factor, 2),
                _fmt(a.efficiency_factor, 2) if a.efficiency_factor else "—",
                str(int(a.kilojoules)) if a.kilojoules else "—",
            ]
            for a in high_if[:8]
        ]
        pdf.simple_table(
            ["Fecha", "Dur.", "NP(W)", "IF", "EF", "kJ"],
            hi_rows,
            col_widths=[28, 22, 22, 22, 22, 64],
            alignments=["C"] * 6,
        )
        if ftp_proposed is not None:
            pdf.ln(1)
            pdf.simple_table(
                ["FTP actual", "FTP propuesto", "Rango probable", "Objetivo IF larga"],
                [[
                    f"{ftp_ref}W" if ftp_ref else "-",
                    f"{ftp_proposed}W",
                    f"{ftp_low}-{ftp_high}W" if ftp_low and ftp_high else "-",
                    "0.72-0.78",
                ]],
                col_widths=[36, 40, 44, 60],
                alignments=["C", "C", "C", "C"],
            )
        pdf.note_box(
            ftp_rationale + " Objetivo IF en sesiones largas: 0.72-0.78."
        )

    # ── PAGE 6: Riesgo y recuperacion ────────────────────────────────────────
    pdf.add_page()
    pdf.section_header("6. Deteccion de Riesgo de Sobreentrenamiento")

    danger_days = sum(1 for t in recent_tsb if t < -25)
    tsb_min_val = min(recent_tsb) if recent_tsb else None

    risk_rows = [
        ["TSB actual",        _fmt(tsb_v),   "< -25 = peligro",     tsb_estado],
        ["HRV (7d media)",    _fmt(avg_hrv, 1), "< 40 ms > 3 dias", "Mayor = mejor recuperacion"],
        ["FC reposo (7d)",    str(avg_rhr) if avg_rhr else "—", "> 58 bpm > 3 dias", "Bradicardia de reposo como referencia"],
        ["TSB < -25 (14d)",   str(danger_days), "0 = perfecto",      f"Minimo reciente: {_fmt(tsb_min_val)}"],
        ["CTL tendencia",     _fmt(ctl_v),   "estable o subiendo",   note_risk],
    ]
    pdf.simple_table(
        ["Indicador", "Valor", "Umbral alerta", "Estado"],
        risk_rows,
        col_widths=[44, 22, 44, 70],
        alignments=["L", "C", "L", "L"],
    )

    # Risk banner
    risk_color = C_GREEN if risk_label == "BAJO" else (C_AMBER if "MOD" in risk_label else C_RED)
    pdf.set_fill_color(*risk_color)
    pdf.set_text_color(*C_WHITE)
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(0, 9, safe(f"  RIESGO SOBREENTRENAMIENTO: {risk_label}"), ln=True, fill=True)
    pdf.ln(3)

    # TSB danger zone chart
    pdf.add_chart(_chart_tsb_danger(records_asc), w=_CHART_W, h=_h(3.0))

    # HRV & RHR chart
    pdf.ln(2)
    pdf.section_header("Estado de Recuperacion — HRV y FC en Reposo")
    pdf.add_chart(_chart_hrv_rhr(records_asc), w=_CHART_W, h=_h(3.4))

    # ── PAGE 7: Progresion aerobica (EF) ─────────────────────────────────────
    if ef_vals:
        pdf.add_page()
        pdf.section_header("7. Progresion Aerobica — Efficiency Factor (EF)")

        pdf.note_box(
            "EF = Potencia Normalizada / FC media. Indica cuantos watts produces "
            "por latido. Una mejora sostenida del EF confirma adaptacion aerobica "
            "sin necesidad de un test formal de FTP."
        )

        ef_table_rows = [
            [m, _fmt(v, 3), f"{(v - ef_vals[0]) / ef_vals[0] * 100:+.1f}%" if i > 0 else "baseline",
             "Mejora sostenida" if i > 0 and v > ef_vals[i-1] else ("Baseline" if i == 0 else "Sin mejora")]
            for i, (m, v) in enumerate(zip(ef_months, ef_vals))
        ]
        pdf.simple_table(
            ["Mes", "EF medio", "Cambio vs inicio", "Interpretacion"],
            ef_table_rows,
            col_widths=[25, 30, 40, 85],
            alignments=["C", "C", "C", "L"],
        )

        pdf.add_chart(_chart_ef_monthly(ef_months, ef_vals), w=_CHART_W, h=_h(3.0))

        if len(ef_vals) >= 2:
            total_pct = (ef_vals[-1] - ef_vals[0]) / ef_vals[0] * 100
            pdf.note_box(
                f"EF de {ef_vals[0]:.3f} a {ef_vals[-1]:.3f} ({total_pct:+.1f}%) "
                f"en el periodo analizado. "
                + ("La mejora indica mayor eficiencia aerobica — FTP probablemente mayor que el registrado."
                   if total_pct > 3 else
                   "Considera sesiones aerobicas largas en Z2 para mejorar el EF.")
            )

    # ── PAGE 8: Recomendaciones ───────────────────────────────────────────────
    pdf.add_page()
    pdf.section_header("8. Recomendaciones Generales hacia el objetivo")

    # Build recommendations based on actual data
    recs = []
    if tsb_v is not None and tsb_v < -20:
        recs.append("RECUPERACION: TSB muy negativo. Reduce volumen un 30-40% esta semana.")
    elif tsb_v is not None and tsb_v > 15:
        recs.append("CARGA: TSB muy positivo. Es buen momento para una sesion exigente o test de FTP.")

    if avg_hrv is not None and avg_hrv < 40:
        recs.append("HRV BAJA: Prioriza recuperacion — solo Z1/Z2 hasta que HRV supere 45 ms durante 3 dias.")

    if avg_rhr is not None and avg_rhr > 58:
        recs.append("FC REPOSO ELEVADA: Senial de fatiga acumulada o inicio de enfermedad. Dia de descanso adicional.")

    if high_if:
        recs.append(f"RITMO EN LARGAS: {len(high_if)} sesiones largas con IF >0.85. Baja el ritmo a IF 0.72-0.78 en salidas >2h.")

    if ftp_proposed is not None:
        recs.append(f"FTP / ZONAS: Actualiza Intervals.icu a {ftp_proposed}W como propuesta conservadora y revalida durante 2 semanas.")
        recs.append(f"Si el trabajo de umbral sigue siendo demasiado llevadero o mantienes largas >0.85 IF, revisa un ajuste adicional hacia {ftp_high}W.")

    if ctl_v is not None and ctl_v < 50:
        recs.append("FITNESS (CTL): CTL bajo. Incrementa volumen gradualmente (+10% max por semana). Prioriza sesiones aerobicas largas Z2.")

    if len(ef_vals) >= 2 and ef_vals[-1] < ef_vals[0]:
        recs.append("EF NEGATIVO: La eficiencia aerobica ha bajado. Revisa sueno, nutricion y estres. Aumenta sesiones Z2 largas.")

    if danger_days > 5:
        recs.append(f"SOBREENTRENAMIENTO: {danger_days} dias con TSB < -25. Limita carga a 600-650 TSS/semana maximos.")

    if not recs:
        recs.append("ESTADO OPTIMO: Mantener la consistencia actual. Progresion gradual de carga (+5-10% mensual).")
        recs.append("Incluye al menos 1 sesion larga aerobica Z2 por semana para mejorar la base.")

    recs += [
        "SENALES DE ALERTA — Para inmediatamente si: TSB < -25 mas de 5 dias seguidos.",
        "Revisa HRV y FC reposo cada manana antes de entrenar como indicadores diarios.",
        "La consistencia supera la intensidad: mejor 4 semanas moderadas que 1 semana maxima.",
    ]

    for i, rec in enumerate(recs):
        pdf.set_font("Helvetica", "B" if i == 0 else "", 8.5)
        pdf.set_text_color(*C_TEXT)
        pdf.cell(6, 6, safe(f"{'*' if i < 3 else '-'}"), ln=False)
        pdf.set_font("Helvetica", "", 8.5)
        pdf.multi_cell(174, 6, safe(rec), ln=True)
        pdf.ln(0.5)

    # ── Final data table (last 30 days) ──────────────────────────────────────
    pdf.ln(3)
    pdf.section_header("Historico de datos (ultimos 30 registros)")
    recent = records_asc[-30:][::-1]
    table_rows = [
        [
            str(r.date),
            _fmt(r.ctl, 1),
            _fmt(r.atl, 1),
            _fmt(r.tsb, 1),
            _fmt(r.hrv, 1),
            str(r.resting_hr) if r.resting_hr else "—",
        ]
        for r in recent
    ]
    pdf.simple_table(
        ["Fecha", "CTL", "ATL", "TSB", "HRV (ms)", "FC reposo"],
        table_rows,
        col_widths=[30, 28, 28, 28, 35, 31],
        alignments=["C"] * 6,
    )

    return bytes(pdf.output())
