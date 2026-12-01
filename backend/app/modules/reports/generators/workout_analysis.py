"""
Generador de PDF de análisis de entrenamiento — adaptado del legacy workout_analysis_service.py.

Diferencias respecto al original:
- No depende de src.core.paths; usa ATHLETE_DATA_ROOT (env var, default /data/athletes)
- generate_workout_pdf() devuelve bytes en lugar de escribir a disco
"""
from __future__ import annotations

import csv
import json
import os
import re
import tempfile
from collections.abc import Mapping
from datetime import datetime, date, timedelta
from pathlib import Path
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from fpdf import FPDF
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.integrations.models import ActivityRecord, ActivityStream

# ── Rutas ─────────────────────────────────────────────────────────────

def _data_root() -> Path:
    return Path(os.environ.get("ATHLETE_DATA_ROOT", "/data/athletes"))

def _athlete_raw_dir(athlete: str) -> Path:
    p = _data_root() / athlete / "raw"
    p.mkdir(parents=True, exist_ok=True)
    return p

def _athlete_streams_dir(athlete: str) -> Path:
    p = _data_root() / athlete / "streams"
    p.mkdir(parents=True, exist_ok=True)
    return p


# ── Estilo ────────────────────────────────────────────────────────────
DARK_BG    = "#0d1117"
CARD_BG    = "#161b22"
GRID_COLOR = "#30363d"
TEXT_COLOR = "#c9d1d9"
BLUE   = "#58a6ff"
RED    = "#f97583"
GREEN  = "#3fb950"
ORANGE = "#d29922"
PURPLE = "#bc8cff"
CYAN   = "#39d2c0"
SOFT_RED = "#ef4444"

FTP_DEFAULT = 210
_DURATION_RE = re.compile(r"(?:(?P<hours>\d+)h)?(?:(?P<minutes>\d+)m)?(?:(?P<seconds>\d+)s)?$")
_INTERVAL_SUMMARY_RE = re.compile(r"(?:(?P<count>\d+)x\s+)?(?P<duration>.+?)\s+(?P<watts>\d+(?:\.\d+)?)w$", re.IGNORECASE)


def _set_dark_style():
    plt.rcParams.update({
        "figure.facecolor": DARK_BG, "axes.facecolor": CARD_BG,
        "axes.edgecolor": GRID_COLOR, "axes.labelcolor": TEXT_COLOR,
        "text.color": TEXT_COLOR, "xtick.color": TEXT_COLOR,
        "ytick.color": TEXT_COLOR, "grid.color": GRID_COLOR,
        "grid.alpha": 0.3, "font.size": 10, "axes.titlesize": 13,
        "axes.labelsize": 11, "legend.facecolor": CARD_BG,
        "legend.edgecolor": GRID_COLOR, "legend.fontsize": 9,
    })


def _sf(v, default: float = 0.0) -> float:
    try:
        return float(v) if v else default
    except (ValueError, TypeError):
        return default


def _hm(s: float) -> str:
    s = int(s)
    h, m = divmod(s, 3600)
    return f"{h}h{m // 60:02d}"


def _get_kj(row: dict) -> float:
    j = row.get("icu_joules")
    if j and _sf(j) > 0:
        return _sf(j) / 1000.0
    return 0.0


def _read_csv(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8", errors="replace") as f:
        return list(csv.DictReader(f))


def _save_chart(fig, name: str, tmpdir: str) -> str:
    path = os.path.join(tmpdir, f"{name}.png")
    fig.savefig(path, dpi=150, bbox_inches="tight", facecolor=DARK_BG)
    plt.close(fig)
    return path


def _smooth(data: np.ndarray, window: int) -> np.ndarray:
    if len(data) < window:
        return data
    kernel = np.ones(window) / window
    return np.convolve(data, kernel, mode="same")


def _cardiac_drift_pct(hr_seg: np.ndarray) -> float:
    if len(hr_seg) < 2:
        return 0.0
    mid = len(hr_seg) // 2
    first_half = hr_seg[:mid]
    second_half = hr_seg[mid:]
    hr_first = first_half[first_half > 0]
    hr_second = second_half[second_half > 0]
    if len(hr_first) == 0 or len(hr_second) == 0:
        return 0.0
    first_mean = float(np.mean(hr_first))
    second_mean = float(np.mean(hr_second))
    if first_mean <= 0:
        return 0.0
    return ((second_mean - first_mean) / first_mean) * 100.0


def _coerce_mapping(value: Any) -> Mapping[str, Any] | None:
    if isinstance(value, Mapping):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return None
        return parsed if isinstance(parsed, Mapping) else None
    return None


def _coerce_list(value: Any) -> list[Any]:
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return []
        return parsed if isinstance(parsed, list) else []
    return []


def _parse_duration_token(value: str) -> int | None:
    cleaned = (value or "").strip().replace(" ", "")
    if not cleaned:
        return None
    match = _DURATION_RE.fullmatch(cleaned)
    if not match:
        return None
    hours = int(match.group("hours") or 0)
    minutes = int(match.group("minutes") or 0)
    seconds = int(match.group("seconds") or 0)
    total = hours * 3600 + minutes * 60 + seconds
    return total if total > 0 else None


def _format_short_duration(seconds: int) -> str:
    total = max(0, int(seconds))
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours:
        return f"{hours}h{minutes:02d}m"
    if minutes:
        return f"{minutes}m{secs:02d}s" if secs else f"{minutes}m"
    return f"{secs}s"


POWER_CURVE_DURATIONS = [
    (1, "1s"),
    (5, "5s"),
    (15, "15s"),
    (30, "30s"),
    (60, "1m"),
    (180, "3m"),
    (300, "5m"),
    (480, "8m"),
    (600, "10m"),
    (720, "12m"),
    (900, "15m"),
    (1200, "20m"),
    (1500, "25m"),
    (1800, "30m"),
    (2400, "40m"),
    (3600, "60m"),
    (5400, "90m"),
    (7200, "120m"),
    (10800, "180m"),
]


def _clean_power_stream(samples: list[Any]) -> list[float]:
    clean: list[float] = []
    for sample in samples:
        if sample is None:
            clean.append(0.0)
            continue
        try:
            clean.append(max(0.0, float(sample)))
        except (TypeError, ValueError):
            clean.append(0.0)
    return clean


def _best_avg_power(watts: list[float], window: int) -> float | None:
    if len(watts) < window:
        return None
    window_sum = sum(watts[:window])
    best = window_sum
    for idx in range(window, len(watts)):
        window_sum += watts[idx] - watts[idx - window]
        if window_sum > best:
            best = window_sum
    return round(best / window, 1)


def _power_curve_from_streams(channels_list: list[Mapping[str, Any]]) -> list[dict]:
    best: dict[int, float] = {}
    for channels in channels_list:
        watts = channels.get("watts") or channels.get("power") or []
        if not isinstance(watts, list) or not watts:
            continue
        clean = _clean_power_stream(watts)
        for secs, _label in POWER_CURVE_DURATIONS:
            value = _best_avg_power(clean, secs)
            if value is not None and value > best.get(secs, 0):
                best[secs] = value
    return [
        {"duration_seconds": secs, "label": label, "watts": best.get(secs)}
        for secs, label in POWER_CURVE_DURATIONS
    ]


async def _load_power_curve_periods(
    db: AsyncSession,
    user_id: int,
    activity_id: int,
    activity_date: date,
) -> dict[str, list[dict]]:
    stream_row = await db.execute(
        select(ActivityStream).where(ActivityStream.activity_id == activity_id)
    )
    activity_stream = stream_row.scalar_one_or_none()

    target_curve = _power_curve_from_streams([activity_stream.channels] if activity_stream else [])

    async def _period_curve(days: int) -> list[dict]:
        start_date = activity_date - timedelta(days=days - 1)
        result = await db.execute(
            select(ActivityStream.channels)
            .join(ActivityRecord, ActivityStream.activity_id == ActivityRecord.id)
            .where(
                ActivityRecord.user_id == user_id,
                ActivityRecord.id != activity_id,
                ActivityRecord.date >= start_date,
                ActivityRecord.date <= activity_date,
            )
        )
        channels_list = [row[0] for row in result.all() if row and row[0]]
        return _power_curve_from_streams(channels_list)

    return {
        "activity": target_curve,
        "90d": await _period_curve(90),
        "365d": await _period_curve(365),
    }


def _chart_power_curve_comparison(
    target_curve: list[dict],
    comparison_curve: list[dict],
    title: str,
    tmpdir: str,
    slug: str,
) -> str | None:
    rows = []
    comparison_map = {item["duration_seconds"]: item["watts"] for item in comparison_curve}
    for point in target_curve:
        rows.append({
            "label": point["label"],
            "primary": point["watts"],
            "comparison": comparison_map.get(point["duration_seconds"]),
        })

    if not any(row["primary"] is not None for row in rows):
        return None

    labels = [row["label"] for row in rows]
    xs = np.arange(len(labels))
    primary = [row["primary"] if row["primary"] is not None else np.nan for row in rows]
    comparison = [row["comparison"] if row["comparison"] is not None else np.nan for row in rows]
    equal_mask = [
        row["primary"] is not None and row["comparison"] is not None and round(row["primary"]) == round(row["comparison"])
        for row in rows
    ]

    _set_dark_style()
    fig, ax = plt.subplots(figsize=(10, 5.5))
    for idx, is_equal in enumerate(equal_mask):
        if is_equal:
            ax.bar(xs[idx], primary[idx], color=SOFT_RED, alpha=0.25, width=0.62, zorder=1)

    ax.plot(xs, primary, color=BLUE, linewidth=2.5, marker="o", label="Actividad", zorder=3)
    if any(not np.isnan(value) for value in comparison):
        ax.plot(xs, comparison, color=ORANGE, linewidth=2.0, linestyle="--", marker="o", label=title, zorder=3)

    ymax = max([value for value in primary if not np.isnan(value)] + [value for value in comparison if not np.isnan(value)] + [1])
    ax.set_ylim(0, ymax * 1.28)
    for idx, value in enumerate(primary):
        if np.isnan(value):
            continue

        cmp_val = comparison[idx] if idx < len(comparison) else np.nan
        has_cmp = not np.isnan(cmp_val)

        # Anotar la actividad (línea azul) — siempre encima de su propio punto
        ax.annotate(
            f"{round(float(value))}W",
            xy=(xs[idx], value),
            xytext=(0, 8),
            textcoords="offset points",
            ha="center",
            va="bottom",
            fontsize=6.5,
            color=BLUE,
            zorder=4,
            clip_on=False,
        )

        # Anotar la referencia (línea naranja) — debajo de su propio punto
        if has_cmp:
            ax.annotate(
                f"{round(float(cmp_val))}W",
                xy=(xs[idx], cmp_val),
                xytext=(0, -8),
                textcoords="offset points",
                ha="center",
                va="top",
                fontsize=6.5,
                color=ORANGE,
                zorder=4,
                clip_on=False,
            )

    ax.set_xticks(xs)
    ax.set_xticklabels(labels, rotation=45, ha="right", fontsize=8)
    ax.set_ylabel("Potencia maxima media (W)")
    ax.set_xlabel("Duracion")
    ax.set_title(f"Curva de potencia vs {title}", fontweight="bold")
    ax.grid(axis="y", alpha=0.3)
    ax.legend(loc="upper right")
    fig.tight_layout()
    return _save_chart(fig, slug, tmpdir)


def _stream_arrays(stream: list[dict]) -> dict[str, np.ndarray] | None:
    if not stream:
        return None
    return {
        "time": np.array([int(r["time"]) for r in stream]),
        "watts": np.array([_sf(r.get("watts")) for r in stream]),
        "heartrate": np.array([_sf(r.get("heartrate")) for r in stream]),
        "cadence": np.array([_sf(r.get("cadence")) for r in stream]),
        "altitude": np.array([_sf(r.get("altitude")) for r in stream]),
        "distance": np.array([_sf(r.get("distance")) for r in stream]),
    }


def _build_interval_metrics(arrays: Mapping[str, np.ndarray], s: int, e: int, ftp: int) -> dict:
    time_arr = arrays["time"]
    watts_arr = arrays["watts"]
    hr_arr = arrays["heartrate"]
    cad_arr = arrays["cadence"]
    alt_arr = arrays["altitude"]
    dist_arr = arrays["distance"]

    last_idx = len(time_arr) - 1
    start_idx = max(0, min(int(s), last_idx))
    end_idx = max(start_idx, min(int(e), last_idx))
    duration = int(max(0, time_arr[end_idx] - time_arr[start_idx]))

    w = watts_arr[start_idx:end_idx + 1]
    w_nonzero = w[w > 0]
    avg_w = float(np.mean(w_nonzero)) if len(w_nonzero) else 0.0
    if len(w) >= 30:
        rolling = np.convolve(w, np.ones(30) / 30, mode="valid")
        np_w = float((np.mean(rolling ** 4)) ** 0.25)
    else:
        np_w = avg_w

    iff = np_w / ftp if ftp > 0 else 0.0
    tss_seg = (duration / 3600) * (iff ** 2) * 100 if duration > 0 else 0.0

    hr_seg = hr_arr[start_idx:end_idx + 1]
    hr_nonzero = hr_seg[hr_seg > 0]
    avg_hr = float(np.mean(hr_nonzero)) if len(hr_nonzero) else 0.0

    cad_seg = cad_arr[start_idx:end_idx + 1]
    cad_nonzero = cad_seg[cad_seg > 0]
    avg_cad = float(np.mean(cad_nonzero)) if len(cad_nonzero) else 0.0

    d_alt = np.diff(alt_arr[start_idx:end_idx + 1])
    gain = float(np.sum(d_alt[d_alt > 0]))
    dist_km = (dist_arr[end_idx] - dist_arr[start_idx]) / 1000
    cardiac_decoupling = _cardiac_drift_pct(hr_seg) if len(hr_nonzero) >= 4 else 0.0

    return {
        "idx_start": start_idx,
        "idx_end": end_idx,
        "t_start": int(time_arr[start_idx]),
        "t_end": int(time_arr[end_idx]),
        "duration": duration,
        "avg_watts": avg_w,
        "np_watts": np_w,
        "intensity_factor": iff,
        "tss": tss_seg,
        "avg_hr": avg_hr,
        "avg_cadence": avg_cad,
        "gain": gain,
        "dist_km": dist_km,
        "cardiac_decoupling": cardiac_decoupling,
    }


def _extract_manual_lap_defs(target: Mapping[str, Any]) -> list[dict]:
    raw_data = _coerce_mapping(target.get("raw_data"))
    summary_source = None
    if raw_data:
        summary_source = raw_data.get("interval_summary")
    if summary_source is None:
        summary_source = target.get("interval_summary")

    summary_rows = _coerce_list(summary_source)
    laps: list[dict] = []
    for row in summary_rows:
        if not isinstance(row, str):
            continue
        match = _INTERVAL_SUMMARY_RE.fullmatch(row.strip())
        if not match:
            continue
        duration = _parse_duration_token(match.group("duration"))
        if duration is None:
            continue
        count = max(1, int(match.group("count") or 1))
        summary_avg_watts = float(match.group("watts"))
        for _ in range(count):
            laps.append({
                "declared_duration": duration,
                "summary_avg_watts": summary_avg_watts,
            })
    return laps


def _detect_manual_laps(
    stream: list[dict],
    target: Mapping[str, Any],
    ftp: int = FTP_DEFAULT,
) -> list[dict]:
    lap_defs = _extract_manual_lap_defs(target)
    arrays = _stream_arrays(stream)
    if not lap_defs or arrays is None:
        return []

    time_arr = arrays["time"]
    if len(time_arr) == 0:
        return []

    last_elapsed = int(time_arr[-1])
    laps: list[dict] = []
    cursor = 0

    for idx, lap_def in enumerate(lap_defs):
        start_t = cursor
        end_t = cursor + int(lap_def["declared_duration"])
        if idx == len(lap_defs) - 1:
            end_t = last_elapsed
        else:
            end_t = min(end_t, last_elapsed)

        start_idx = int(np.searchsorted(time_arr, start_t, side="left"))
        if start_idx >= len(time_arr):
            break
        end_idx = int(np.searchsorted(time_arr, end_t, side="right") - 1)
        if end_idx < start_idx:
            end_idx = min(len(time_arr) - 1, start_idx + 1)

        lap = _build_interval_metrics(arrays, start_idx, end_idx, ftp)
        lap["lap_number"] = len(laps) + 1
        lap["declared_duration"] = int(lap_def["declared_duration"])
        lap["summary_avg_watts"] = float(lap_def["summary_avg_watts"])
        laps.append(lap)

        cursor = end_t
        if cursor >= last_elapsed:
            break

    return laps


def _apply_manual_lap_phases(laps: list[dict], ftp: int) -> list[dict]:
    if not laps:
        return []

    for lap in laps:
        lap["phase"] = "main"
        lap["phase_label"] = "Bloque principal"

    if len(laps) < 3:
        return laps

    np_values = np.array([lap["np_watts"] for lap in laps], dtype=float)
    peak_np = float(np.max(np_values)) if len(np_values) else 0.0
    avg_np = float(np.mean(np_values)) if len(np_values) else 0.0
    main_threshold = max(ftp * 0.68, avg_np * 1.02, peak_np * 0.78)
    candidates = [
        idx for idx, lap in enumerate(laps)
        if lap["np_watts"] >= main_threshold or lap["intensity_factor"] >= 0.8
    ]
    if not candidates:
        peak_idx = int(np.argmax(np_values)) if len(np_values) else 0
        candidates = [peak_idx]

    first_main = min(candidates)
    last_main = max(candidates)
    block_laps = laps[first_main:last_main + 1]
    block_mean_np = sum(lap["np_watts"] for lap in block_laps) / len(block_laps)

    if first_main > 0:
        warmup = laps[:first_main]
        warmup_mean_np = sum(lap["np_watts"] for lap in warmup) / len(warmup)
        warmup_duration = sum(lap["duration"] for lap in warmup)
        if warmup_mean_np <= block_mean_np * 0.9 and warmup_duration >= 180:
            for lap in warmup:
                lap["phase"] = "warmup"
                lap["phase_label"] = "Calentamiento"

    if last_main < len(laps) - 1:
        cooldown = laps[last_main + 1 :]
        cooldown_mean_np = sum(lap["np_watts"] for lap in cooldown) / len(cooldown)
        cooldown_duration = sum(lap["duration"] for lap in cooldown)
        if cooldown_mean_np <= block_mean_np * 0.9 and cooldown_duration >= 180:
            for lap in cooldown:
                lap["phase"] = "cooldown"
                lap["phase_label"] = "Enfriamiento"

    peak_idx = int(np.argmax(np_values)) if len(np_values) else 0
    if all(lap["phase"] == "main" for lap in laps):
        if 0 < peak_idx < len(laps) - 1:
            left_gap = laps[peak_idx]["np_watts"] - laps[0]["np_watts"]
            right_gap = laps[peak_idx]["np_watts"] - laps[-1]["np_watts"]
            if left_gap >= 20 and right_gap >= 20:
                laps[0]["phase"] = "warmup"
                laps[0]["phase_label"] = "Calentamiento"
                laps[-1]["phase"] = "cooldown"
                laps[-1]["phase_label"] = "Enfriamiento"

    return laps


def _describe_manual_lap_structure(laps: list[dict]) -> str:
    if not laps:
        return ""

    groups: list[tuple[str, int, int]] = []
    current_phase = laps[0]["phase_label"]
    start = laps[0]["lap_number"]
    end = start

    for lap in laps[1:]:
        if lap["phase_label"] == current_phase:
            end = lap["lap_number"]
            continue
        groups.append((current_phase, start, end))
        current_phase = lap["phase_label"]
        start = lap["lap_number"]
        end = start

    groups.append((current_phase, start, end))
    if len(groups) == 1 and groups[0][0] == "Bloque principal":
        return "No se detecta una separacion clara entre calentamiento, bloque principal y enfriamiento."

    parts = []
    for phase_label, start_lap, end_lap in groups:
        lap_span = f"L{start_lap}" if start_lap == end_lap else f"L{start_lap}-L{end_lap}"
        parts.append(f"{phase_label}: {lap_span}")
    return "Estructura detectada: " + " | ".join(parts)


def _manual_lap_insights(laps: list[dict], ftp: int) -> list[str]:
    if not laps:
        return []

    peak_lap = max(laps, key=lambda lap: lap["np_watts"])
    longest_lap = max(laps, key=lambda lap: lap["duration"])
    avg_np = sum(lap["np_watts"] for lap in laps) / len(laps)
    avg_decoupling = sum(lap["cardiac_decoupling"] for lap in laps) / len(laps)
    variability = np.array([lap["np_watts"] for lap in laps], dtype=float)
    cv_pct = float(np.std(variability) / np.mean(variability) * 100) if len(variability) > 1 and np.mean(variability) > 0 else 0.0

    first_half = laps[: max(1, len(laps) // 2)]
    second_half = laps[len(laps) // 2 :] if len(laps) > 1 else laps
    first_np = sum(lap["np_watts"] for lap in first_half) / len(first_half)
    second_np = sum(lap["np_watts"] for lap in second_half) / len(second_half)
    delta_np = second_np - first_np

    insights = []
    structure_text = _describe_manual_lap_structure(laps)
    if structure_text:
        insights.append(structure_text)

    insights.extend([
        f"Lap mas exigente: L{peak_lap['lap_number']} con NP {peak_lap['np_watts']:.0f}W, IF {peak_lap['intensity_factor']:.2f} y {_format_short_duration(peak_lap['duration'])} de trabajo.",
        f"Lap mas largo: L{longest_lap['lap_number']} con {_format_short_duration(longest_lap['duration'])} a {longest_lap['avg_watts']:.0f}W medios.",
    ])

    if abs(delta_np) >= 10:
        trend = "progresion" if delta_np > 0 else "caida"
        insights.append(
            f"La segunda mitad muestra una {trend} de potencia frente a la primera ({delta_np:+.0f}W NP), util para valorar pacing y capacidad de sostener el esfuerzo."
        )
    else:
        insights.append(
            f"La distribucion de la carga es estable entre la primera y la segunda mitad ({delta_np:+.0f}W NP), sin cambios marcados de pacing."
        )

    consistency = "muy consistente" if cv_pct <= 8 else "moderadamente variable" if cv_pct <= 15 else "muy variable"
    aerobic_load = "alta" if avg_np >= ftp * 0.9 else "media" if avg_np >= ftp * 0.75 else "controlada"
    insights.append(
        f"Con una NP media de {avg_np:.0f}W ({avg_np/ftp*100:.0f}% FTP), el bloque manual tiene una exigencia {aerobic_load} y una ejecucion {consistency} (CV {cv_pct:.1f}%)."
    )

    if avg_decoupling >= 5:
        insights.append(
            f"El desacople medio de FC es {avg_decoupling:+.1f}%, senal de deriva cardiovascular relevante en el conjunto de laps."
        )
    elif avg_decoupling <= -3:
        insights.append(
            f"El desacople medio de FC es {avg_decoupling:+.1f}%, sin deriva negativa relevante y con respuesta cardiaca contenida."
        )
    else:
        insights.append(
            f"El desacople medio de FC es {avg_decoupling:+.1f}%, dentro de un rango estable para este bloque manual."
        )

    return insights


# ── Stream loader ──────────────────────────────────────────────────────

def _find_stream_file(athlete: str, target_date: str) -> Path | None:
    streams_dir = _athlete_streams_dir(athlete)
    pattern = f"{target_date}_*_streams.csv"
    matches = list(streams_dir.glob(pattern))
    return matches[0] if matches else None


def _load_stream(athlete: str, target_date: str) -> list[dict]:
    path = _find_stream_file(athlete, target_date)
    if path is None:
        return []
    return _read_csv(path)


def _pretty_athlete_name(name: str) -> str:
    cleaned = (name or "Juan").replace("_", " ").replace("-", " ").strip()
    return cleaned.title() or "Juan"


def _date_to_iso(value: Any) -> str:
    isoformat_fn = getattr(value, "isoformat", None)
    if callable(isoformat_fn):
        return str(isoformat_fn())
    return ""


def _is_ride_type(activity_type: str | None) -> bool:
    raw = (activity_type or "").strip().lower()
    if not raw:
        return True
    return (
        raw == "ride"
        or "ride" in raw
        or "cycl" in raw
        or raw in {"virtualride", "virtual ride", "indoor", "indoor cycling"}
    )


def _normalize_activity_record(activity: Any) -> dict:
    raw_type = getattr(activity, "activity_type", None)
    raw_data = getattr(activity, "raw_data", None)
    return {
        "id": getattr(activity, "id", None),
        "date": _date_to_iso(getattr(activity, "date", None)),
        "name": getattr(activity, "name", None) or "Ride",
        "type": "Ride" if _is_ride_type(raw_type) else (raw_type or "Activity"),
        "moving_time": getattr(activity, "moving_time_seconds", None),
        "distance": float(activity.distance_meters) if getattr(activity, "distance_meters", None) is not None else 0.0,
        "icu_weighted_avg_watts": float(activity.normalized_power_watts) if getattr(activity, "normalized_power_watts", None) is not None else 0.0,
        "average_heartrate": float(activity.avg_heart_rate) if getattr(activity, "avg_heart_rate", None) is not None else 0.0,
        "icu_training_load": float(activity.training_load) if getattr(activity, "training_load", None) is not None else 0.0,
        "intensity_factor": float(activity.intensity_factor) if getattr(activity, "intensity_factor", None) is not None else 0.0,
        "efficiency_factor": float(activity.efficiency_factor) if getattr(activity, "efficiency_factor", None) is not None else 0.0,
        "icu_joules": float(activity.kilojoules) * 1000 if getattr(activity, "kilojoules", None) is not None else 0.0,
        "raw_data": raw_data,
    }


def _normalize_form_record(record: Any) -> dict:
    return {
        "date": _date_to_iso(getattr(record, "date", None)),
        "ctl": float(record.ctl) if getattr(record, "ctl", None) is not None else None,
        "atl": float(record.atl) if getattr(record, "atl", None) is not None else None,
        "tsb": float(record.tsb) if getattr(record, "tsb", None) is not None else None,
        "hrv": float(record.hrv) if getattr(record, "hrv", None) is not None else None,
        "restingHR": int(record.resting_hr) if getattr(record, "resting_hr", None) is not None else None,
    }


def _channels_to_stream_rows(channels: Mapping[str, Any] | None) -> list[dict]:
    if not channels:
        return []

    arrays = {k: v for k, v in channels.items() if isinstance(v, list)}
    if not arrays:
        return []

    sample_count = max((len(v) for v in arrays.values()), default=0)
    if sample_count <= 0:
        return []

    time_values = arrays.get("time") or []

    def _value(name: str, idx: int, default: float | int = 0):
        values = arrays.get(name) or []
        if idx < len(values) and values[idx] is not None:
            return values[idx]
        return default

    rows: list[dict] = []
    for idx in range(sample_count):
        time_val = time_values[idx] if idx < len(time_values) and time_values[idx] is not None else idx
        rows.append({
            "time": int(time_val),
            "watts": _value("watts", idx),
            "heartrate": _value("heartrate", idx),
            "cadence": _value("cadence", idx),
            "altitude": _value("altitude", idx),
            "distance": _value("distance", idx),
        })
    return rows


async def load_workout_analysis_data_from_db(
    db: Any,
    user_id: int,
    activity_id: int | None = None,
    target_date: str | None = None,
) -> tuple[dict, list[dict], list[dict], list[dict], dict[str, list[dict]]]:
    from app.modules.form.repository import list_form_records_since
    from app.modules.integrations.repository import (
        get_activity_by_id,
        get_activity_stream,
        list_activities,
        list_activities_for_report,
    )

    activity = None

    if activity_id is not None:
        activity = await get_activity_by_id(db, user_id, activity_id)
    elif target_date:
        target_day = date.fromisoformat(target_date)
        same_day_activities, _ = await list_activities(
            db,
            user_id,
            page=1,
            per_page=50,
            start_date=target_day,
            end_date=target_day,
        )
        if same_day_activities:
            activity = max(
                same_day_activities,
                key=lambda row: (row.moving_time_seconds or 0, row.id),
            )

    if activity is None:
        if target_date:
            raise RuntimeError(f"No se encontro ninguna actividad para {target_date}")
        raise RuntimeError("No se encontro la actividad seleccionada")

    window_start = activity.date - timedelta(days=365)
    activities = [
        _normalize_activity_record(row)
        for row in await list_activities_for_report(db, user_id, window_start)
    ]

    pmc_data = [
        _normalize_form_record(row)
        for row in await list_form_records_since(db, user_id, activity.date - timedelta(weeks=6))
        if row.date <= activity.date
    ]

    stream_row = await get_activity_stream(db, activity.id)
    stream = _channels_to_stream_rows(stream_row.channels if stream_row else None)
    power_curve_context = await _load_power_curve_periods(db, user_id, activity.id, activity.date)

    return _normalize_activity_record(activity), activities, pmc_data, stream, power_curve_context


# ── Detección de series ───────────────────────────────────────────────

def _detect_power_segments(
    stream: list[dict],
    min_watts: int,
    min_duration_s: int = 120,
    ftp: int = FTP_DEFAULT,
) -> list[dict]:
    if not stream:
        return []

    time_arr  = np.array([int(r["time"]) for r in stream])
    watts_arr = np.array([_sf(r.get("watts")) for r in stream])
    hr_arr    = np.array([_sf(r.get("heartrate")) for r in stream])
    cad_arr   = np.array([_sf(r.get("cadence")) for r in stream])
    alt_arr   = np.array([_sf(r.get("altitude")) for r in stream])
    dist_arr  = np.array([_sf(r.get("distance")) for r in stream])

    above = watts_arr >= min_watts

    raw_segs: list[tuple[int, int]] = []
    in_seg, start_i = False, 0
    for i in range(len(stream)):
        if above[i] and not in_seg:
            in_seg, start_i = True, i
        elif not above[i] and in_seg:
            in_seg = False
            raw_segs.append((start_i, i))
    if in_seg:
        raw_segs.append((start_i, len(stream) - 1))

    merged: list[tuple[int, int]] = []
    for seg in raw_segs:
        if merged and (time_arr[seg[0]] - time_arr[merged[-1][1]]) < 30:
            merged[-1] = (merged[-1][0], seg[1])
        else:
            merged.append(seg)

    result: list[dict] = []
    for s, e in merged:
        duration = int(time_arr[e] - time_arr[s])
        if duration < min_duration_s:
            continue
        w = watts_arr[s:e + 1]
        w_nonzero = w[w > 0]
        avg_w = float(np.mean(w_nonzero)) if len(w_nonzero) else 0.0
        if avg_w < min_watts:
            continue
        if len(w) >= 30:
            rolling = np.convolve(w, np.ones(30) / 30, mode="valid")
            np_w = float((np.mean(rolling ** 4)) ** 0.25)
        else:
            np_w = avg_w
        iff = np_w / ftp
        tss_seg = (duration / 3600) * (iff ** 2) * 100
        hr_seg  = hr_arr[s:e + 1]
        hr_nonzero = hr_seg[hr_seg > 0]
        avg_hr = float(np.mean(hr_nonzero)) if len(hr_nonzero) else 0.0
        cad_seg = cad_arr[s:e + 1]
        cad_nonzero = cad_seg[cad_seg > 0]
        avg_cad = float(np.mean(cad_nonzero)) if len(cad_nonzero) else 0.0
        d_alt = np.diff(alt_arr[s:e + 1])
        gain = float(np.sum(d_alt[d_alt > 0]))
        dist_km = (dist_arr[e] - dist_arr[s]) / 1000
        cardiac_decoupling = _cardiac_drift_pct(hr_seg) if len(hr_nonzero) >= 4 else 0.0
        result.append({
            "idx_start": s, "idx_end": e,
            "t_start": int(time_arr[s]), "t_end": int(time_arr[e]),
            "duration": duration,
            "avg_watts": avg_w, "np_watts": np_w,
            "intensity_factor": iff, "tss": tss_seg,
            "avg_hr": avg_hr, "avg_cadence": avg_cad,
            "gain": gain, "dist_km": dist_km,
            "cardiac_decoupling": cardiac_decoupling,
        })

    return result


# ── Detección de subidas ──────────────────────────────────────────────

def _detect_climbs(
    stream: list[dict],
    min_duration_s: int = 600,
    min_gain_m: float = 40.0,
    ftp: int = FTP_DEFAULT,
) -> list[dict]:
    if not stream:
        return []

    time_arr  = np.array([int(r["time"]) for r in stream])
    alt_arr   = np.array([_sf(r.get("altitude")) for r in stream])
    watts_arr = np.array([_sf(r.get("watts")) for r in stream])
    hr_arr    = np.array([_sf(r.get("heartrate")) for r in stream])
    dist_arr  = np.array([_sf(r.get("distance")) for r in stream])

    alt_smooth = _smooth(alt_arr, 60)
    grad = np.gradient(alt_smooth)
    grad_smooth = _smooth(grad, 120)
    climbing = grad_smooth > 0.015

    raw_segs: list[tuple[int, int]] = []
    in_climb, start_i = False, 0
    for i in range(len(stream)):
        if climbing[i] and not in_climb:
            in_climb, start_i = True, i
        elif not climbing[i] and in_climb:
            in_climb = False
            raw_segs.append((start_i, i))
    if in_climb:
        raw_segs.append((start_i, len(stream) - 1))

    merged: list[tuple[int, int]] = []
    for seg in raw_segs:
        if merged and (time_arr[seg[0]] - time_arr[merged[-1][1]]) < 60:
            merged[-1] = (merged[-1][0], seg[1])
        else:
            merged.append(seg)

    result: list[dict] = []
    for s, e in merged:
        duration = int(time_arr[e] - time_arr[s])
        d_alt = np.diff(alt_smooth[s:e + 1])
        gain = float(np.sum(d_alt[d_alt > 0]))
        if duration < min_duration_s or gain < min_gain_m:
            continue
        dist_km = (dist_arr[e] - dist_arr[s]) / 1000
        slope_pct = (gain / (dist_km * 1000) * 100) if dist_km > 0 else 0.0
        vam = (gain / duration * 3600) if duration > 0 else 0.0
        w_seg = watts_arr[s:e + 1]
        w_nonzero = w_seg[w_seg > 0]
        avg_w = float(np.mean(w_nonzero)) if len(w_nonzero) else 0.0
        hr_seg = hr_arr[s:e + 1]
        hr_nonzero = hr_seg[hr_seg > 0]
        avg_hr = float(np.mean(hr_nonzero)) if len(hr_nonzero) else 0.0
        cardiac_drift = _cardiac_drift_pct(hr_seg)
        result.append({
            "idx_start": s, "idx_end": e,
            "t_start": int(time_arr[s]), "t_end": int(time_arr[e]),
            "duration": duration,
            "gain": gain, "dist_km": dist_km,
            "slope_pct": slope_pct, "vam": vam,
            "alt_start": float(alt_smooth[s]), "alt_end": float(alt_smooth[e]),
            "avg_watts": avg_w, "avg_hr": avg_hr,
            "cardiac_drift": cardiac_drift,
        })

    return result


# ── Gráficas ──────────────────────────────────────────────────────────

def _chart_power_stream(stream, segments, climbs, tmpdir, ftp=FTP_DEFAULT) -> str:
    time_arr  = np.array([int(r["time"]) for r in stream]) / 60
    watts_arr = np.array([_sf(r.get("watts")) for r in stream])
    hr_arr    = np.array([_sf(r.get("heartrate")) for r in stream])
    alt_arr   = np.array([_sf(r.get("altitude")) for r in stream])
    watts_s   = _smooth(watts_arr, 30)

    _set_dark_style()
    fig, (ax1, ax2, ax3) = plt.subplots(3, 1, figsize=(12, 9), sharex=True)

    ax1.plot(time_arr, watts_s, color=BLUE, linewidth=0.8, alpha=0.9, label="Potencia 30s")
    ax1.axhline(ftp, color=RED, linewidth=1, linestyle="--", alpha=0.7, label=f"FTP {ftp}W")
    ax1.axhline(ftp * 0.75, color=ORANGE, linewidth=0.8, linestyle=":", alpha=0.6, label="75% FTP")
    for seg in segments:
        ax1.axvspan(seg["t_start"] / 60, seg["t_end"] / 60, color=GREEN, alpha=0.2)
    ax1.set_ylabel("Potencia (W)")
    ax1.set_title("Perfil de potencia con series destacadas", fontweight="bold")
    ax1.legend(loc="upper right", fontsize=8)
    ax1.grid(alpha=0.2)

    ax2.plot(time_arr, hr_arr, color=RED, linewidth=0.8, alpha=0.9, label="FC")
    for climb in climbs:
        ax2.axvspan(climb["t_start"] / 60, climb["t_end"] / 60, color=PURPLE, alpha=0.2)
    ax2.set_ylabel("FC (bpm)")
    ax2.set_title("Frecuencia cardiaca (subidas en morado)", fontweight="bold")
    ax2.legend(loc="upper right", fontsize=8)
    ax2.grid(alpha=0.2)

    ax3.fill_between(time_arr, alt_arr, alpha=0.4, color=CYAN, label="Altitud")
    ax3.plot(time_arr, alt_arr, color=CYAN, linewidth=0.8)
    for climb in climbs:
        ax3.axvspan(climb["t_start"] / 60, climb["t_end"] / 60, color=PURPLE, alpha=0.25)
    ax3.set_ylabel("Altitud (m)")
    ax3.set_xlabel("Tiempo (min)")
    ax3.set_title("Perfil de altitud (subidas en morado)", fontweight="bold")
    ax3.legend(loc="upper right", fontsize=8)
    ax3.grid(alpha=0.2)

    fig.tight_layout()
    return _save_chart(fig, "chart_stream", tmpdir)


def _chart_interval_detail(
    intervals,
    tmpdir,
    chart_name: str,
    title: str,
    label_prefix: str,
    metric_label: str,
) -> str | None:
    if not intervals:
        return None
    n = len(intervals)
    labels = [f"{label_prefix}{i+1}\n{_format_short_duration(seg['duration'])}" for i, seg in enumerate(intervals)]
    avg_w  = [s["avg_watts"] for s in intervals]
    np_w   = [s["np_watts"] for s in intervals]
    hr_v   = [s["avg_hr"] for s in intervals]
    iff_v  = [s["intensity_factor"] for s in intervals]

    _set_dark_style()
    fig, axes = plt.subplots(1, 3, figsize=(12, 4))
    xs = np.arange(n)
    w = 0.35
    axes[0].bar(xs - w/2, avg_w, w, color=BLUE, label="Avg W", zorder=3)
    axes[0].bar(xs + w/2, np_w, w, color=GREEN, label="NP W", zorder=3)
    axes[0].set_xticks(xs); axes[0].set_xticklabels(labels)
    axes[0].set_title(f"Potencia por {metric_label}", fontweight="bold")
    axes[0].legend(fontsize=8); axes[0].grid(axis="y", alpha=0.3)

    axes[1].bar(xs, hr_v, color=RED, zorder=3)
    for i, v in enumerate(hr_v):
        axes[1].text(i, v + 1, f"{v:.0f}", ha="center", va="bottom", fontsize=9, color=TEXT_COLOR)
    axes[1].set_xticks(xs); axes[1].set_xticklabels(labels)
    axes[1].set_title(f"FC media por {metric_label}", fontweight="bold")
    axes[1].grid(axis="y", alpha=0.3)

    axes[2].bar(xs, iff_v, color=ORANGE, zorder=3)
    for i, v in enumerate(iff_v):
        axes[2].text(i, v + 0.005, f"{v:.2f}", ha="center", va="bottom", fontsize=9, color=TEXT_COLOR)
    axes[2].set_xticks(xs); axes[2].set_xticklabels(labels)
    axes[2].set_title(f"IF por {metric_label}", fontweight="bold")
    axes[2].grid(axis="y", alpha=0.3)

    fig.suptitle(title, fontweight="bold", fontsize=13, y=1.02)
    fig.tight_layout()
    return _save_chart(fig, chart_name, tmpdir)


def _chart_segments_detail(segments, tmpdir) -> str | None:
    return _chart_interval_detail(
        segments,
        tmpdir,
        chart_name="chart_segments",
        title="Analisis de series de potencia",
        label_prefix="S",
        metric_label="serie",
    )


def _chart_manual_laps_detail(laps, tmpdir) -> str | None:
    return _chart_interval_detail(
        laps,
        tmpdir,
        chart_name="chart_manual_laps",
        title="Analisis de laps manuales",
        label_prefix="L",
        metric_label="lap",
    )


def _chart_climbs_detail(stream, climbs, tmpdir) -> str | None:
    if not climbs:
        return None
    alt_arr  = np.array([_sf(r.get("altitude")) for r in stream])
    time_arr = np.array([int(r["time"]) for r in stream])
    alt_smooth = _smooth(alt_arr, 60)

    n = len(climbs)
    cols = min(n, 3)
    rows_n = (n + cols - 1) // cols
    _set_dark_style()
    fig, axes = plt.subplots(rows_n, cols, figsize=(cols * 4, rows_n * 3))
    if n == 1:
        axes = np.array([[axes]])
    elif rows_n == 1:
        axes = axes.reshape(1, -1)

    for i, climb in enumerate(climbs):
        ax = axes[i // cols][i % cols]
        s, e = climb["idx_start"], climb["idx_end"]
        t_min = (time_arr[s:e + 1] - time_arr[s]) / 60
        alt_seg = alt_smooth[s:e + 1]
        ax.fill_between(t_min, alt_seg, alpha=0.4, color=CYAN)
        ax.plot(t_min, alt_seg, color=CYAN, linewidth=1.5)
        ax.set_title(
            f"Subida {i+1}: {climb['gain']:.0f}m / {climb['dist_km']:.1f}km\n"
            f"{climb['slope_pct']:.1f}% | VAM {climb['vam']:.0f} | {climb['duration']//60}min",
            fontsize=9, fontweight="bold",
        )
        ax.set_xlabel("Tiempo (min)", fontsize=8)
        ax.set_ylabel("Alt (m)", fontsize=8)
        ax.grid(alpha=0.2)

    for i in range(n, rows_n * cols):
        axes[i // cols][i % cols].set_visible(False)

    fig.suptitle("Perfil de subidas detectadas", fontweight="bold", fontsize=13, y=1.02)
    fig.tight_layout()
    return _save_chart(fig, "chart_climbs", tmpdir)


def _chart_recent_context(target, activities, target_date, tmpdir) -> str:
    recent = sorted(
        [a for a in activities if a["type"] == "Ride" and a["date"] < target_date and _sf(a.get("moving_time")) > 0],
        key=lambda x: x["date"], reverse=True,
    )[:4]
    recent.reverse()
    sessions = recent + [target]
    labels = [a["date"][5:] for a in sessions]
    tss_vals = [_sf(a.get("icu_training_load")) for a in sessions]
    kj_vals  = [_get_kj(a) for a in sessions]
    if_vals  = [_sf(a.get("intensity_factor")) for a in sessions]
    colors = [ORANGE] * len(recent) + [GREEN]

    _set_dark_style()
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10, 4))

    bars1 = ax1.bar(labels, tss_vals, color=colors, width=0.6, edgecolor="none", zorder=3)
    for b, v in zip(bars1, tss_vals):
        ax1.text(b.get_x() + b.get_width() / 2, b.get_height() + 2, f"{v:.0f}",
                 ha="center", va="bottom", fontweight="bold", color=TEXT_COLOR, fontsize=10)
    ax1.set_ylabel("TSS")
    ax1.set_title("TSS - sesiones recientes", fontweight="bold")
    ax1.grid(axis="y", alpha=0.3)

    bars2 = ax2.bar(labels, kj_vals, color=colors, width=0.6, edgecolor="none", zorder=3)
    for b, v in zip(bars2, kj_vals):
        ax2.text(b.get_x() + b.get_width() / 2, b.get_height() + 10, f"{v:.0f}",
                 ha="center", va="bottom", fontweight="bold", color=TEXT_COLOR, fontsize=9)
    ax2_r = ax2.twinx()
    ax2_r.plot(labels, if_vals, color=RED, marker="o", markersize=7, linewidth=2, zorder=4, label="IF")
    ax2.set_ylabel("kJ")
    ax2_r.set_ylabel("IF", color=RED)
    ax2.set_title("kJ e IF recientes", fontweight="bold")
    ax2.grid(axis="y", alpha=0.3)

    fig.suptitle(f"Contexto reciente hasta {target_date}", fontweight="bold", fontsize=14, y=1.02)
    fig.tight_layout()
    return _save_chart(fig, "chart_recent", tmpdir)


def _chart_similar_comparison(target, activities, target_date, tmpdir) -> str:
    mt = _sf(target.get("moving_time"))
    iff = _sf(target.get("intensity_factor"))
    margin_mt = max(mt * 0.25, 1800)
    margin_if = 0.08

    similar = sorted(
        [
            a for a in activities
            if a["date"] != target_date and a["type"] == "Ride"
            and abs(_sf(a.get("moving_time")) - mt) <= margin_mt
            and abs(_sf(a.get("intensity_factor")) - iff) <= margin_if
            and _sf(a.get("intensity_factor")) > 0
        ],
        key=lambda x: x["date"], reverse=True,
    )[:6]

    all_sessions = [target] + similar
    labels = [a["date"][5:] for a in all_sessions]
    metrics = [
        ("icu_weighted_avg_watts", "NP (W)", BLUE),
        ("average_heartrate", "FC media (bpm)", ORANGE),
        ("efficiency_factor", "EF", CYAN),
        ("icu_joules", "kJ", PURPLE),
    ]
    _set_dark_style()
    fig, axes = plt.subplots(2, 2, figsize=(10, 7))
    for ax, (key, title, color) in zip(axes.flatten(), metrics):
        vals = [_get_kj(a) if key == "icu_joules" else _sf(a.get(key)) for a in all_sessions]
        colors = [GREEN if a == target else color for a in all_sessions]
        ax.bar(labels, vals, color=colors, width=0.6, edgecolor="none", zorder=3)
        mx = max(vals) if vals else 1
        for i, (b, v) in enumerate(zip(ax.patches, vals)):
            fmt = f"{v:.3f}" if key == "efficiency_factor" else f"{v:.0f}"
            ax.text(b.get_x() + b.get_width() / 2, v + mx * 0.03, fmt,
                    ha="center", va="bottom", fontsize=8, color=TEXT_COLOR)
        ax.set_title(title, fontweight="bold")
        ax.grid(axis="y", alpha=0.3)
        ax.tick_params(axis="x", rotation=45)
    fig.suptitle(f"Comparativa: {target_date[5:]} (verde) vs sesiones similares", fontweight="bold", fontsize=13, y=1.02)
    fig.tight_layout()
    return _save_chart(fig, "chart_similar", tmpdir)


def _chart_pmc_trend(pmc_data, target_date, tmpdir) -> str | None:
    cutoff = (date.fromisoformat(target_date) - timedelta(weeks=6)).isoformat()
    rows = sorted([r for r in pmc_data if cutoff <= r.get("date", "") <= target_date], key=lambda r: r["date"])
    if len(rows) < 3:
        return None
    dates_str = [r["date"][5:] for r in rows]
    ctl = [_sf(r.get("ctl")) for r in rows]
    atl = [_sf(r.get("atl")) for r in rows]
    tsb = [_sf(r.get("tsb")) for r in rows]
    xs = range(len(dates_str))

    _set_dark_style()
    fig, ax = plt.subplots(figsize=(10, 4))
    ax.plot(xs, ctl, color=BLUE, linewidth=2, label="CTL (fitness)")
    ax.plot(xs, atl, color=ORANGE, linewidth=2, label="ATL (fatiga)")
    ax2 = ax.twinx()
    ax2.fill_between(xs, tsb, 0, where=[t >= 0 for t in tsb], color=GREEN, alpha=0.3, label="TSB+")
    ax2.fill_between(xs, tsb, 0, where=[t < 0 for t in tsb], color=RED, alpha=0.3, label="TSB-")
    ax2.axhline(0, color=GRID_COLOR, linewidth=1)
    ax2.set_ylabel("TSB", color=TEXT_COLOR)
    step = max(1, len(dates_str) // 8)
    ax.set_xticks(list(xs)[::step])
    ax.set_xticklabels(dates_str[::step], rotation=45, ha="right", fontsize=8)
    ax.set_ylabel("CTL / ATL")
    ax.set_title("PMC - Ultimas 6 semanas", fontweight="bold")
    ax.legend(loc="upper left", fontsize=8)
    ax2.legend(loc="upper right", fontsize=8)
    ax.grid(alpha=0.2)
    fig.tight_layout()
    return _save_chart(fig, "chart_pmc", tmpdir)


# ── Clase PDF ──────────────────────────────────────────────────────────

class _PDF(FPDF):
    def __init__(self, athlete_name: str, target_date: str, timestamp: str):
        super().__init__("P", "mm", "A4")
        self._athlete_name = athlete_name
        self._td = target_date
        self._ts = timestamp

    def header(self):
        self.set_font("Helvetica", "B", 9)
        self.set_text_color(100, 100, 100)
        self.cell(0, 7, f"Analisis Entrenamiento - {self._athlete_name} | {self._td}", 0, 1, "C")
        self.set_draw_color(200, 200, 200)
        self.line(10, self.get_y(), 200, self.get_y())
        self.ln(3)

    def footer(self):
        self.set_y(-15)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(128, 128, 128)
        self.cell(0, 10, f"Datos: Intervals.icu | Generado: {self._ts} | Pag {self.page_no()}", 0, 0, "C")

    def h1(self, t: str):
        self.set_x(10); self.set_font("Helvetica", "B", 16)
        self.set_text_color(26, 26, 46); self.cell(0, 10, t, 0, 1); self.ln(4)

    def h2(self, t: str):
        self.set_x(10); self.ln(3); self.set_font("Helvetica", "B", 13)
        self.set_text_color(22, 33, 62); self.cell(0, 8, t, 0, 1); self.ln(3)

    def h3(self, t: str):
        self.set_x(10); self.ln(1); self.set_font("Helvetica", "B", 11)
        self.set_text_color(15, 52, 96); self.cell(0, 7, t, 0, 1); self.ln(2)

    def p(self, t: str):
        self.set_x(10); self.set_font("Helvetica", "", 9)
        self.set_text_color(30, 30, 30); self.multi_cell(190, 5, t); self.ln(2)

    def li(self, t: str):
        self.set_x(10); self.set_font("Helvetica", "", 9)
        self.set_text_color(30, 30, 30); self.multi_cell(190, 5, "  - " + t)

    def box(self, t: str, color: tuple = (22, 120, 60)):
        self.set_x(10); self.set_fill_color(*color)
        self.set_text_color(255, 255, 255); self.set_font("Helvetica", "B", 11)
        self.cell(190, 10, t, 0, 1, "C", True)
        self.set_text_color(30, 30, 30); self.ln(3)

    def tbl(self, headers, rows, widths=None, cell_styles=None):
        self.set_x(10)
        n = len(headers)
        if widths is None:
            widths = [190 / n] * n
        self.set_font("Helvetica", "B", 8)
        self.set_fill_color(22, 33, 62); self.set_text_color(255, 255, 255)
        for i in range(n):
            self.cell(widths[i], 6, headers[i], 1, 0, "C", True)
        self.ln(); self.set_font("Helvetica", "", 8); self.set_text_color(30, 30, 30)
        alt = False
        for row_idx, row in enumerate(rows):
            self.set_x(10)
            base_fill = (242, 242, 248) if alt else (255, 255, 255)
            for i in range(n):
                style = cell_styles.get((row_idx, i), {}) if cell_styles else {}
                fill_color = style.get("fill_color", base_fill)
                text_color = style.get("text_color", (30, 30, 30))
                font_style = style.get("font_style", "")
                self.set_fill_color(*fill_color)
                self.set_text_color(*text_color)
                self.set_font("Helvetica", font_style, 8)
                align = "L" if i == 0 else "C"
                self.cell(widths[i], 5.5, str(row[i]), 1, 0, align, True)
            self.ln(); alt = not alt
        self.set_font("Helvetica", "", 8)
        self.set_text_color(30, 30, 30)
        self.ln(3)

    def add_img(self, filepath, titulo=None):
        if filepath and os.path.exists(filepath):
            if titulo:
                self.h3(titulo)
            self.image(filepath, x=10, w=190)
            self.ln(5)
            return True
        return False


# ── API pública ────────────────────────────────────────────────────────

def generate_workout_pdf_from_data(
    athlete_name: str,
    target: dict,
    activities: list[dict],
    pmc_data: list[dict],
    stream: list[dict],
    ftp: int = FTP_DEFAULT,
    power_curve_context: dict[str, list[dict]] | None = None,
) -> bytes:
    import shutil

    target_date = str(target.get("date") or "")[:10]
    if not target_date:
        raise RuntimeError("La actividad seleccionada no tiene fecha valida")

    pmc_target = next((r for r in pmc_data if r["date"] == target_date), None)

    tmpdir = tempfile.mkdtemp(prefix="cycling_analisis_")
    timestamp = datetime.now().strftime("%d/%m/%Y %H:%M")

    try:
        min_series_watts = int(ftp * 0.75)
        segments = _detect_power_segments(stream, min_series_watts, min_duration_s=120, ftp=ftp)
        manual_laps = _detect_manual_laps(stream, target, ftp=ftp)
        climbs   = _detect_climbs(stream, min_duration_s=600, min_gain_m=40.0, ftp=ftp)

        chart_recent   = _chart_recent_context(target, activities, target_date, tmpdir)
        chart_similar  = _chart_similar_comparison(target, activities, target_date, tmpdir)
        chart_pmc      = _chart_pmc_trend(pmc_data, target_date, tmpdir)
        chart_stream   = _chart_power_stream(stream, segments, climbs, tmpdir, ftp) if stream else None
        chart_segments = _chart_segments_detail(segments, tmpdir)
        manual_laps = _apply_manual_lap_phases(manual_laps, ftp)
        chart_manual_laps = _chart_manual_laps_detail(manual_laps, tmpdir)
        chart_climbs   = _chart_climbs_detail(stream, climbs, tmpdir) if stream else None
        activity_curve = (power_curve_context or {}).get("activity") or []
        curve_90d = (power_curve_context or {}).get("90d") or []
        curve_365d = (power_curve_context or {}).get("365d") or []
        chart_curve_90d = _chart_power_curve_comparison(activity_curve, curve_90d, "ultimos 90 dias", tmpdir, "chart_power_curve_90d")
        chart_curve_365d = _chart_power_curve_comparison(activity_curve, curve_365d, "ultimos 365 dias", tmpdir, "chart_power_curve_365d")

        mt   = _sf(target.get("moving_time"))
        dist = _sf(target.get("distance"))
        vel  = dist / mt * 3.6 if mt > 0 else 0.0
        ap   = _sf(target.get("icu_joules")) / mt if mt > 0 else 0.0
        np_  = _sf(target.get("icu_weighted_avg_watts"))
        vi   = np_ / ap if ap > 0 else 0.0
        iff  = _sf(target.get("intensity_factor"))
        tss  = _sf(target.get("icu_training_load"))
        kj   = _get_kj(target)
        fc   = _sf(target.get("average_heartrate"))
        ef   = _sf(target.get("efficiency_factor"))

        if iff >= 0.91:
            clasificacion = "UMBRAL / VO2MAX"
            box_color = (171, 73, 47)
        elif iff >= 0.76:
            clasificacion = "SWEET SPOT / TEMPO"
            box_color = (171, 73, 47)
        elif iff >= 0.56:
            clasificacion = "ENDURANCE / AEROBICO MEDIO"
            box_color = (22, 120, 60)
        else:
            clasificacion = "RECUPERACION / BASE AEROBICA"
            box_color = (50, 80, 150)

        similar = sorted(
            [
                a for a in activities
                if a["date"] != target_date and a["type"] == "Ride"
                and abs(_sf(a.get("moving_time")) - mt) <= max(mt * 0.25, 1800)
                and abs(_sf(a.get("intensity_factor")) - iff) <= 0.08
                and _sf(a.get("intensity_factor")) > 0
            ],
            key=lambda x: x["date"], reverse=True,
        )[:6]
        avg_np = sum(_sf(s.get("icu_weighted_avg_watts")) for s in similar) / len(similar) if similar else 0
        avg_fc = sum(_sf(s.get("average_heartrate")) for s in similar) / len(similar) if similar else 0
        avg_ef = sum(_sf(s.get("efficiency_factor")) for s in similar) / len(similar) if similar else 0

        pdf = _PDF(athlete_name, target_date, timestamp)
        pdf.set_auto_page_break(True, 20)
        pdf.add_page()

        pdf.h1(f"Analisis Entrenamiento - {target_date}")
        pdf.p(f"Atleta: {athlete_name} | FTP referencia: {ftp}W | Generado: {timestamp}")
        pdf.box(f"CLASIFICACION: {clasificacion} | IF {iff:.2f} | TSS {tss:.0f}", box_color)

        pdf.h2("0. Resumen ejecutivo")
        pdf.li(f"Duracion: {_hm(mt)} | Distancia: {dist/1000:.1f} km | kJ: {kj:.0f}")
        pdf.li(f"NP: {np_:.0f}W | AP: {ap:.0f}W | IF: {iff:.3f} | TSS: {tss:.0f}")
        pdf.li(f"FC media: {fc:.0f} bpm | EF: {ef:.3f} | VI: {vi:.2f}")
        if pmc_target:
            pdf.li(
                f"PMC del dia: CTL {_sf(pmc_target.get('ctl')):.1f}, "
                f"ATL {_sf(pmc_target.get('atl')):.1f}, "
                f"TSB {_sf(pmc_target.get('tsb')):+.1f}, "
                f"HRV {_sf(pmc_target.get('hrv')):.0f} ms, "
                f"FC rep {_sf(pmc_target.get('restingHR')):.0f} bpm"
            )

        pdf.h2("1. Metricas de la sesion")
        pdf.tbl(
            ["Metrica", "Valor", "Nota"],
            [
                ["Fecha", target_date, target.get("name", "-")],
                ["Duracion", _hm(mt), ""],
                ["Distancia", f"{dist/1000:.1f} km", ""],
                ["Velocidad media", f"{vel:.1f} km/h", ""],
                ["NP (Normalized Power)", f"{np_:.0f} W", f"{'Alta' if np_ > ftp * 0.85 else 'Media-baja'} carga fisiologica"],
                ["AP (Avg Power)", f"{ap:.0f} W", ""],
                ["IF", f"{iff:.3f}", clasificacion],
                ["TSS", f"{tss:.0f}", f"{'Alta' if tss > 150 else 'Media' if tss > 80 else 'Baja'} carga"],
                ["FC media", f"{fc:.0f} bpm", ""],
                ["EF", f"{ef:.3f}", f"{'Buena' if ef > 1.4 else 'Normal'} eficiencia"],
                ["VI", f"{vi:.2f}", "Estable" if vi < 1.05 else "Variable"],
                ["kJ", f"{kj:.0f}", "Trabajo mecanico total"],
            ],
            [45, 35, 110],
        )

        if pmc_target:
            pdf.h3(f"Estado PMC - {target_date}")
            pdf.tbl(
                ["CTL", "ATL", "TSB", "HRV", "FC reposo"],
                [[
                    f"{_sf(pmc_target.get('ctl')):.1f}",
                    f"{_sf(pmc_target.get('atl')):.1f}",
                    f"{_sf(pmc_target.get('tsb')):+.1f}",
                    f"{_sf(pmc_target.get('hrv')):.0f} ms",
                    f"{_sf(pmc_target.get('restingHR')):.0f} bpm",
                ]],
                [38, 38, 38, 38, 38],
            )

        pdf.add_img(chart_recent, "Grafico: Contexto sesiones recientes")

        pdf.add_page()
        pdf.h2("2. Comparativa con sesiones similares")
        if similar:
            sim_rows = []
            for sess in [target] + similar:
                sim_rows.append([
                    sess["date"],
                    _hm(_sf(sess.get("moving_time"))),
                    f"{_sf(sess.get('icu_weighted_avg_watts')):.0f}",
                    f"{_sf(sess.get('intensity_factor')):.3f}",
                    f"{_sf(sess.get('average_heartrate')):.0f}",
                    f"{_sf(sess.get('efficiency_factor')):.3f}",
                    f"{_get_kj(sess):.0f}",
                ])
            pdf.tbl(["Fecha", "Dur.", "NP(W)", "IF", "FC", "EF", "kJ"], sim_rows, [32, 20, 22, 22, 22, 26, 22])
            pdf.add_img(chart_similar, "Grafico: Comparativa con sesiones de carga similar")

            pdf.add_page()
            pdf.h2("3. Lectura tecnica")
            pdf.li(f"NP {np_:.0f}W frente a media similar {avg_np:.0f}W ({'+' if np_ >= avg_np else ''}{np_ - avg_np:.0f}W).")
            pdf.li(f"FC media {fc:.0f} bpm frente a media similar {avg_fc:.0f} bpm.")
            pdf.li(f"EF {ef:.3f} frente a media similar {avg_ef:.3f}.")
            trend_np = "por encima" if np_ > avg_np else "por debajo"
            trend_fc = "por encima" if fc > avg_fc else "por debajo"
            pdf.li(
                f"La potencia normalizada esta {trend_np} de la media historica de sesiones de carga similar, "
                f"con una respuesta cardiaca {trend_fc} de lo habitual. "
                f"El IF {iff:.2f} indica una sesion de categoria {clasificacion}."
            )
        else:
            pdf.p("No hay sesiones historicas suficientemente similares para comparar.")

        if chart_pmc:
            pdf.add_img(chart_pmc, "Grafico: Evolucion PMC - ultimas 6 semanas")

        if chart_stream:
            pdf.add_page()
            pdf.h2("4. Perfil completo - Potencia, FC y Altitud")
            pdf.add_img(chart_stream)

        if chart_curve_90d or chart_curve_365d:
            pdf.add_page()
            pdf.h2("4B. Curva de potencia de la actividad")
            pdf.p(
                "La curva compara el mejor esfuerzo de esta actividad frente a los mejores valores acumulados "
                "de los ultimos 90 dias y de los ultimos 365 dias. Las barras rojas marcan duraciones en las "
                "que la actividad iguala la referencia comparada."
            )
            if chart_curve_90d:
                pdf.add_img(chart_curve_90d, "Grafico: Actividad vs ultimos 90 dias")
            else:
                pdf.p("No hay suficiente historico en 90 dias para comparar la curva de potencia.")
            if chart_curve_365d:
                pdf.add_img(chart_curve_365d, "Grafico: Actividad vs ultimos 365 dias")
            else:
                pdf.p("No hay suficiente historico en 365 dias para comparar la curva de potencia.")

        pdf.add_page()
        pdf.h2(f"5. Series de potencia (>={min_series_watts}W, >=2min)")
        if segments:
            seg_rows = []
            seg_cell_styles: dict[tuple[int, int], dict] = {}
            for i, seg in enumerate(segments):
                t0 = f"{seg['t_start']//60}:{seg['t_start']%60:02d}"
                t1 = f"{seg['t_end']//60}:{seg['t_end']%60:02d}"
                row_idx = len(seg_rows)
                seg_rows.append([
                    f"S{i+1}",
                    f"{t0}-{t1}",
                    f"{seg['duration']//60}min",
                    f"{seg['avg_watts']:.0f}W",
                    f"{seg['np_watts']:.0f}W",
                    f"{seg['intensity_factor']:.2f}",
                    f"{seg['tss']:.0f}",
                    f"{seg['avg_hr']:.0f}",
                    f"{seg['avg_cadence']:.0f}",
                    f"{seg['gain']:.0f}m",
                    f"{seg['cardiac_decoupling']:+.1f}%",
                ])
                if seg["cardiac_decoupling"] > 5.0:
                    seg_cell_styles[(row_idx, 10)] = {"text_color": (180, 0, 0), "font_style": "B"}
            pdf.tbl(
                ["#", "Tiempo", "Dur.", "Avg W", "NP", "IF", "TSS", "FC", "Cad", "Dsn.", "Desac.\nFC"],
                seg_rows,
                [12, 28, 16, 18, 18, 16, 14, 14, 14, 16, 20],
                cell_styles=seg_cell_styles,
            )
            pdf.add_img(chart_segments)
            total_tss_segs = sum(s["tss"] for s in segments)
            total_t_segs   = sum(s["duration"] for s in segments)
            avg_np_segs    = sum(s["np_watts"] for s in segments) / len(segments)
            pdf.li(f"Total: {len(segments)} series | {total_t_segs//60} min en carga | TSS acumulado: {total_tss_segs:.0f}")
            pdf.li(f"NP media de las series: {avg_np_segs:.0f}W ({avg_np_segs/ftp*100:.0f}% FTP)")
            pdf.li(f"Umbral usado: {min_series_watts}W (75% FTP de referencia {ftp}W)")
        else:
            pdf.p(f"No se detectaron series de potencia >={min_series_watts}W durante >=2 minutos consecutivos.")

        pdf.add_page()
        pdf.h2("6. Laps manuales")
        if manual_laps:
            lap_rows = []
            lap_cell_styles: dict[tuple[int, int], dict] = {}
            for lap in manual_laps:
                t0 = f"{lap['t_start']//60}:{lap['t_start']%60:02d}"
                t1 = f"{lap['t_end']//60}:{lap['t_end']%60:02d}"
                row_idx = len(lap_rows)
                lap_rows.append([
                    f"L{lap['lap_number']}",
                    lap["phase_label"],
                    f"{t0}-{t1}",
                    _format_short_duration(lap['duration']),
                    f"{lap['avg_watts']:.0f}W",
                    f"{lap['np_watts']:.0f}W",
                    f"{lap['intensity_factor']:.2f}",
                    f"{lap['tss']:.0f}",
                    f"{lap['avg_hr']:.0f}",
                    f"{lap['avg_cadence']:.0f}",
                    f"{lap['gain']:.0f}m",
                    f"{lap['cardiac_decoupling']:+.1f}%",
                ])
                if lap["cardiac_decoupling"] > 5.0:
                    lap_cell_styles[(row_idx, 11)] = {"text_color": (180, 0, 0), "font_style": "B"}
                if lap["phase"] == "warmup":
                    lap_cell_styles[(row_idx, 1)] = {"fill_color": (227, 242, 253), "font_style": "B"}
                elif lap["phase"] == "cooldown":
                    lap_cell_styles[(row_idx, 1)] = {"fill_color": (232, 245, 233), "font_style": "B"}
                else:
                    lap_cell_styles[(row_idx, 1)] = {"fill_color": (255, 243, 224), "font_style": "B"}
            pdf.tbl(
                ["#", "Fase", "Tiempo", "Dur.", "Avg W", "NP", "IF", "TSS", "FC", "Cad", "Dsn.", "Desac.\nFC"],
                lap_rows,
                [10, 28, 24, 16, 16, 16, 14, 14, 12, 12, 14, 14],
                cell_styles=lap_cell_styles,
            )
            pdf.add_img(chart_manual_laps)
            total_tss_laps = sum(l["tss"] for l in manual_laps)
            total_t_laps = sum(l["duration"] for l in manual_laps)
            avg_np_laps = sum(l["np_watts"] for l in manual_laps) / len(manual_laps)
            peak_lap = max(manual_laps, key=lambda l: l["np_watts"])
            pdf.li(f"Total: {len(manual_laps)} laps | {_format_short_duration(total_t_laps)} acumulados | TSS acumulado: {total_tss_laps:.0f}")
            pdf.li(f"NP media de los laps: {avg_np_laps:.0f}W ({avg_np_laps/ftp*100:.0f}% FTP)")
            pdf.li(f"Lap mas exigente: L{peak_lap['lap_number']} con NP {peak_lap['np_watts']:.0f}W e IF {peak_lap['intensity_factor']:.2f}")
            pdf.h3("Lectura tecnica de los laps")
            for insight in _manual_lap_insights(manual_laps, ftp):
                pdf.li(insight)
        else:
            pdf.p("No se encontraron laps manuales analizables en el resumen de intervalos de la actividad.")

        pdf.add_page()
        pdf.h2("7. Analisis de subidas (>10min, >40m desnivel)")
        if climbs:
            climb_rows = []
            climb_cell_styles: dict[tuple[int, int], dict] = {}
            for i, c in enumerate(climbs):
                t0 = f"{c['t_start']//60}:{c['t_start']%60:02d}"
                row_idx = len(climb_rows)
                climb_rows.append([
                    f"#{i+1}",
                    t0,
                    f"{c['duration']//60}min",
                    f"{c['dist_km']:.1f}km",
                    f"{c['slope_pct']:.1f}%",
                    f"{c['vam']:.0f}m/h",
                    f"{c['avg_watts']:.0f}W",
                    f"{c['avg_hr']:.0f}bpm",
                    f"{c['cardiac_drift']:+.1f}%",
                    f"{c['alt_start']:.0f}-{c['alt_end']:.0f}m",
                ])
                if c["cardiac_drift"] > 5.0:
                    climb_cell_styles[(row_idx, 8)] = {"text_color": (180, 0, 0), "font_style": "B"}
            pdf.tbl(
                ["#", "Inicio", "Dur.", "Dist.", "Pend.", "VAM", "Avg W", "FC", "Deriva\nFC", "Alt"],
                climb_rows,
                [10, 20, 16, 16, 16, 18, 18, 16, 18, 42],
                cell_styles=climb_cell_styles,
            )
            pdf.add_img(chart_climbs)
            total_gain = sum(c["gain"] for c in climbs)
            total_climb_t = sum(c["duration"] for c in climbs)
            avg_vam = sum(c["vam"] for c in climbs) / len(climbs)
            pdf.li(f"Total: {len(climbs)} subidas | {total_climb_t//60} min escalando | {total_gain:.0f}m desnivel acumulado")
            pdf.li(f"VAM media: {avg_vam:.0f} m/h")
        else:
            pdf.p("No se detectaron subidas significativas (>10min, >40m) en este entrenamiento.")

        pdf.h2("8. Veredicto")
        pdf.box(f"SESION {clasificacion} - TSS {tss:.0f} | kJ {kj:.0f}", box_color)
        pdf.p(
            f"El entrenamiento del {target_date} representa una sesion de caracter {clasificacion.lower()}. "
            f"Con un TSS de {tss:.0f} y {kj:.0f} kJ de trabajo mecanico, el estimulo es "
            f"{'alto' if tss > 150 else 'moderado' if tss > 80 else 'bajo'} para el estado de forma actual. "
            f"Recuperacion recomendada: {'24-48h' if tss > 150 else '12-24h' if tss > 80 else 'minima'}."
        )

        return bytes(pdf.output())

    finally:
        try:
            shutil.rmtree(tmpdir)
        except Exception:
            pass

def generate_workout_pdf(athlete: str, target_date: str, ftp: int = FTP_DEFAULT) -> bytes:
    """
    Genera el PDF de análisis de entrenamiento y lo devuelve como bytes.
    Lanza RuntimeError si no se encuentra la actividad en los CSVs.

    athlete: nombre del atleta (= subdirectorio en ATHLETE_DATA_ROOT), e.g. "juan"
    target_date: "YYYY-MM-DD"
    ftp: FTP de referencia en vatios
    """
    data_dir = _athlete_raw_dir(athlete)
    activities = _read_csv(data_dir / "intervals_activities.csv")
    pmc_data   = _read_csv(data_dir / "intervals_pmc.csv")

    target = next(
        (a for a in activities if a["date"] == target_date and a["type"] == "Ride"),
        None,
    )
    if target is None:
        target = next((a for a in activities if a["date"] == target_date), None)
    if target is None:
        raise RuntimeError(
            f"No se encontro ninguna actividad para {target_date} "
            "en intervals_activities.csv"
        )

    stream = _load_stream(athlete, target_date)
    return generate_workout_pdf_from_data(
        _pretty_athlete_name(athlete),
        target,
        activities,
        pmc_data,
        stream,
        ftp=ftp,
        power_curve_context=None,
    )
