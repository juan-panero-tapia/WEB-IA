"""
AI Chat PDF generator — creates PDF reports from AI analysis.

Uses the same fpdf2 + matplotlib stack as the existing reports module.
"""
from __future__ import annotations

import io
import logging
import re
from datetime import datetime, timezone

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.dates as mdates
import numpy as np
from fpdf import FPDF

logger = logging.getLogger(__name__)

# ── Style constants (matching existing reports) ────────────────────────────────

PRIMARY = (30, 64, 175)  # #1E40AF
TEAL = (13, 148, 136)
AMBER = (245, 158, 11)
GREEN = (22, 163, 74)
RED = (220, 38, 38)
GRAY = (100, 116, 139)
LIGHT_BG = (248, 250, 252)


def _safe(text: str) -> str:
    """Encode text safely for fpdf2 (Latin-1 compat)."""
    return text.encode("latin-1", errors="replace").decode("latin-1")


def _apply_chart_style(ax):
    """Apply consistent chart styling."""
    ax.set_facecolor("#F8FAFC")
    ax.grid(True, alpha=0.3, linestyle="--")
    ax.tick_params(labelsize=8, colors="#64748B")
    for spine in ax.spines.values():
        spine.set_color("#E2E8F0")


def _fig_to_bytes(fig) -> bytes:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=150, bbox_inches="tight", facecolor="#FFFFFF")
    plt.close(fig)
    buf.seek(0)
    return buf.read()


# ── Chart generators ──────────────────────────────────────────────────────────

def _chart_activities_tss(activities: list[dict]) -> bytes | None:
    """Bar chart of TSS over time from activity data."""
    dated = [a for a in activities if a.get("training_load_tss") and a.get("date")]
    if len(dated) < 2:
        return None
    dates = [datetime.fromisoformat(a["date"]) for a in dated]
    tss = [a["training_load_tss"] for a in dated]

    fig, ax = plt.subplots(figsize=(8, 3))
    _apply_chart_style(ax)
    ax.bar(dates, tss, color=f"#{PRIMARY[0]:02x}{PRIMARY[1]:02x}{PRIMARY[2]:02x}", alpha=0.8, width=0.8)
    ax.set_ylabel("TSS", fontsize=8, color="#64748B")
    ax.set_title("Carga de entrenamiento (TSS)", fontsize=10, color="#334155", pad=10)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    fig.autofmt_xdate()
    return _fig_to_bytes(fig)


def _chart_activities_power(activities: list[dict]) -> bytes | None:
    """Line chart of average/normalized power over time."""
    dated = [a for a in activities if a.get("avg_power_watts") and a.get("date")]
    if len(dated) < 2:
        return None
    dates = [datetime.fromisoformat(a["date"]) for a in dated]
    avg_p = [a["avg_power_watts"] for a in dated]
    np_p = [a.get("normalized_power_watts") or a["avg_power_watts"] for a in dated]

    fig, ax = plt.subplots(figsize=(8, 3))
    _apply_chart_style(ax)
    ax.plot(dates, avg_p, color=f"#{TEAL[0]:02x}{TEAL[1]:02x}{TEAL[2]:02x}", label="Potencia media", linewidth=1.5)
    ax.plot(dates, np_p, color=f"#{AMBER[0]:02x}{AMBER[1]:02x}{AMBER[2]:02x}", label="NP", linewidth=1.5, linestyle="--")
    ax.set_ylabel("Vatios", fontsize=8, color="#64748B")
    ax.set_title("Potencia por actividad", fontsize=10, color="#334155", pad=10)
    ax.legend(fontsize=7)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    fig.autofmt_xdate()
    return _fig_to_bytes(fig)


def _chart_fitness_pmc(fitness_data: list[dict]) -> bytes | None:
    """PMC chart — CTL, ATL, TSB."""
    dated = [f for f in fitness_data if f.get("ctl") is not None and f.get("date")]
    if len(dated) < 3:
        return None
    dates = [datetime.fromisoformat(f["date"]) for f in dated]
    ctl = [f["ctl"] for f in dated]
    atl = [f["atl"] for f in dated]
    tsb = [f.get("tsb") or (f["ctl"] - f["atl"]) for f in dated]

    fig, ax1 = plt.subplots(figsize=(8, 3.5))
    _apply_chart_style(ax1)
    ax1.plot(dates, ctl, color=f"#{PRIMARY[0]:02x}{PRIMARY[1]:02x}{PRIMARY[2]:02x}", label="CTL (Fitness)", linewidth=1.5)
    ax1.plot(dates, atl, color=f"#{RED[0]:02x}{RED[1]:02x}{RED[2]:02x}", label="ATL (Fatiga)", linewidth=1.5)
    ax1.set_ylabel("CTL / ATL", fontsize=8, color="#64748B")

    ax2 = ax1.twinx()
    colors = [f"#{GREEN[0]:02x}{GREEN[1]:02x}{GREEN[2]:02x}" if v >= 0 else f"#{RED[0]:02x}{RED[1]:02x}{RED[2]:02x}" for v in tsb]
    ax2.bar(dates, tsb, alpha=0.3, color=colors, width=0.8, label="TSB (Forma)")
    ax2.set_ylabel("TSB", fontsize=8, color="#64748B")
    ax2.axhline(y=0, color="#94A3B8", linewidth=0.5, linestyle="-")

    ax1.set_title("Performance Management Chart", fontsize=10, color="#334155", pad=10)
    lines1, labels1 = ax1.get_legend_handles_labels()
    lines2, labels2 = ax2.get_legend_handles_labels()
    ax1.legend(lines1 + lines2, labels1 + labels2, fontsize=7, loc="upper left")
    ax1.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    fig.autofmt_xdate()
    return _fig_to_bytes(fig)


def _chart_sleep(sleep_data: list[dict]) -> bytes | None:
    """Stacked bar chart of sleep phases."""
    dated = [s for s in sleep_data if s.get("total_sleep_hours") and s.get("date")]
    if len(dated) < 2:
        return None
    dates = [datetime.fromisoformat(s["date"]) for s in dated]
    deep = [s.get("deep_sleep_hours") or 0 for s in dated]
    rem = [s.get("rem_sleep_hours") or 0 for s in dated]
    light = [s.get("light_sleep_hours") or 0 for s in dated]

    fig, ax = plt.subplots(figsize=(8, 3))
    _apply_chart_style(ax)
    ax.bar(dates, deep, color=f"#{PRIMARY[0]:02x}{PRIMARY[1]:02x}{PRIMARY[2]:02x}", label="Profundo", alpha=0.9)
    ax.bar(dates, rem, bottom=deep, color=f"#{TEAL[0]:02x}{TEAL[1]:02x}{TEAL[2]:02x}", label="REM", alpha=0.9)
    bottoms = [d + r for d, r in zip(deep, rem)]
    ax.bar(dates, light, bottom=bottoms, color="#94A3B8", label="Ligero", alpha=0.6)
    ax.set_ylabel("Horas", fontsize=8, color="#64748B")
    ax.set_title("Fases de sueño", fontsize=10, color="#334155", pad=10)
    ax.legend(fontsize=7)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    fig.autofmt_xdate()
    return _fig_to_bytes(fig)


def _chart_heart_rate(activities: list[dict]) -> bytes | None:
    """Heart rate trend over activities."""
    dated = [a for a in activities if a.get("avg_heart_rate") and a.get("date")]
    if len(dated) < 2:
        return None
    dates = [datetime.fromisoformat(a["date"]) for a in dated]
    hr = [a["avg_heart_rate"] for a in dated]

    fig, ax = plt.subplots(figsize=(8, 2.5))
    _apply_chart_style(ax)
    ax.plot(dates, hr, color=f"#{RED[0]:02x}{RED[1]:02x}{RED[2]:02x}", linewidth=1.5, marker="o", markersize=3)
    ax.set_ylabel("bpm", fontsize=8, color="#64748B")
    ax.set_title("Frecuencia cardíaca media por actividad", fontsize=10, color="#334155", pad=10)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    fig.autofmt_xdate()
    return _fig_to_bytes(fig)


def _chart_efficiency(activities: list[dict]) -> bytes | None:
    """Efficiency Factor trend."""
    dated = [a for a in activities if a.get("efficiency_factor") and a.get("date")]
    if len(dated) < 2:
        return None
    dates = [datetime.fromisoformat(a["date"]) for a in dated]
    ef = [a["efficiency_factor"] for a in dated]

    fig, ax = plt.subplots(figsize=(8, 2.5))
    _apply_chart_style(ax)
    ax.plot(dates, ef, color=f"#{GREEN[0]:02x}{GREEN[1]:02x}{GREEN[2]:02x}", linewidth=1.5, marker="o", markersize=3)
    ax.set_ylabel("EF", fontsize=8, color="#64748B")
    ax.set_title("Factor de eficiencia (NP/FC)", fontsize=10, color="#334155", pad=10)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m"))
    fig.autofmt_xdate()
    return _fig_to_bytes(fig)


# ── PDF builder ───────────────────────────────────────────────────────────────

class AiReportPDF(FPDF):
    """Custom PDF class matching the platform's report style."""

    def __init__(self, title: str, athlete_name: str = ""):
        super().__init__()
        self._report_title = title
        self._athlete_name = athlete_name
        self.set_auto_page_break(auto=True, margin=20)

    def header(self):
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(*PRIMARY)
        self.cell(0, 6, _safe("Performance Platform — Coach IA"), new_x="LMARGIN", new_y="NEXT")
        self.set_draw_color(*PRIMARY)
        self.set_line_width(0.5)
        self.line(15, self.get_y(), self.w - 15, self.get_y())
        self.ln(4)
        self.set_font("Helvetica", "B", 14)
        self.set_text_color(51, 65, 85)
        self.cell(0, 8, _safe(self._report_title), new_x="LMARGIN", new_y="NEXT")
        if self._athlete_name:
            self.set_font("Helvetica", "", 9)
            self.set_text_color(*GRAY)
            self.cell(0, 5, _safe(f"Atleta: {self._athlete_name}"), new_x="LMARGIN", new_y="NEXT")
        self.ln(4)

    def footer(self):
        self.set_y(-15)
        self.set_font("Helvetica", "I", 7)
        self.set_text_color(*GRAY)
        now_str = datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")
        self.cell(0, 5, _safe(f"Generado por Coach IA — {now_str}"), align="L")
        self.cell(0, 5, f"{self.page_no()}/{{nb}}", align="R")


def _strip_markdown(text: str) -> str:
    """Minimal Markdown cleanup for PDF rendering."""
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    text = re.sub(r"\*(.+?)\*", r"\1", text)
    text = re.sub(r"`(.+?)`", r"\1", text)
    return text


def generate_ai_report(
    title: str,
    description: str,
    sections: list[dict],
    athlete_name: str,
    collected_data: dict,
) -> bytes:
    """Generate a PDF report from AI analysis sections and collected data.

    Args:
        title: Report title
        description: Brief description
        sections: List of {heading, text} from the AI
        athlete_name: Athlete display name
        collected_data: Dict of data retrieved during the conversation turn,
            keyed by function name (e.g., "activities", "fitness_data", etc.)
    """
    pdf = AiReportPDF(title, athlete_name)
    pdf.alias_nb_pages()
    pdf.add_page()

    # Description
    if description:
        pdf.set_font("Helvetica", "I", 9)
        pdf.set_text_color(*GRAY)
        pdf.multi_cell(0, 5, _safe(description))
        pdf.ln(4)

    # Auto-generate charts from collected data
    charts: list[tuple[str, bytes]] = []
    activities = collected_data.get("activities", [])
    fitness_data = collected_data.get("fitness_data", [])
    sleep_data = collected_data.get("sleep_data", [])

    if activities:
        tss_chart = _chart_activities_tss(activities)
        if tss_chart:
            charts.append(("Carga de entrenamiento", tss_chart))
        power_chart = _chart_activities_power(activities)
        if power_chart:
            charts.append(("Tendencia de potencia", power_chart))
        hr_chart = _chart_heart_rate(activities)
        if hr_chart:
            charts.append(("Frecuencia cardíaca", hr_chart))
        ef_chart = _chart_efficiency(activities)
        if ef_chart:
            charts.append(("Eficiencia", ef_chart))

    if fitness_data:
        pmc_chart = _chart_fitness_pmc(fitness_data)
        if pmc_chart:
            charts.append(("Performance Management Chart", pmc_chart))

    if sleep_data:
        sleep_chart = _chart_sleep(sleep_data)
        if sleep_chart:
            charts.append(("Análisis de sueño", sleep_chart))

    # Insert charts
    if charts:
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(51, 65, 85)
        pdf.cell(0, 8, _safe("Gráficas"), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(2)

        for chart_title, chart_bytes in charts:
            if pdf.get_y() > 220:
                pdf.add_page()
            pdf.set_font("Helvetica", "B", 9)
            pdf.set_text_color(*TEAL)
            pdf.cell(0, 5, _safe(chart_title), new_x="LMARGIN", new_y="NEXT")
            img_stream = io.BytesIO(chart_bytes)
            pdf.image(img_stream, x=15, w=pdf.w - 30)
            pdf.ln(6)

    # AI analysis sections
    if sections:
        if charts:
            pdf.add_page()
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(51, 65, 85)
        pdf.cell(0, 8, _safe("Análisis"), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(2)

        for section in sections:
            if pdf.get_y() > 240:
                pdf.add_page()
            heading = section.get("heading", "")
            text = section.get("text", "")

            pdf.set_font("Helvetica", "B", 10)
            pdf.set_text_color(*PRIMARY)
            pdf.cell(0, 6, _safe(heading), new_x="LMARGIN", new_y="NEXT")
            pdf.ln(1)

            pdf.set_font("Helvetica", "", 9)
            pdf.set_text_color(51, 65, 85)
            cleaned = _strip_markdown(text)
            for line in cleaned.split("\n"):
                line = line.strip()
                if not line:
                    pdf.ln(2)
                    continue
                if line.startswith("- ") or line.startswith("• "):
                    pdf.cell(5)
                    pdf.multi_cell(pdf.w - 35, 4.5, _safe(f"• {line[2:]}"))
                else:
                    pdf.multi_cell(0, 4.5, _safe(line))
            pdf.ln(4)

    return pdf.output()
