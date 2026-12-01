"""Relative activity evaluation, records and deep-dynamics analytics.

The module answers four questions:

1. How good was this activity *relative to the athlete's other activities*?
2. Which best power / best distance marks did it set?
3. How efficient is the pedalling technique (smoothness, torque, balance)?
4. How is the running form evolving (oscillation, ground contact, ratio...)?

Best power and best distance values are expensive to compute from the
per-second streams, so they are cached in ``activity_evaluations``.  Every
relative metric (percentile, rank, records) is recomputed from those small
JSON payloads only.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import date, datetime, timedelta, timezone
from statistics import median
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.auth.models import User, UserRole
from app.modules.dynamics.models import ActivityEvaluation
from app.modules.form.service import _best_avg_powers, _power_series
from app.modules.integrations.models import ActivityRecord, ActivityStream
from app.shared.email import render_notification_html, send_email

logger = logging.getLogger(__name__)

# ── Contexts ──────────────────────────────────────────────────────────────────

POWER_WINDOWS: list[tuple[int, str]] = [
    (1, "1s"),
    (5, "5s"),
    (10, "10s"),
    (15, "15s"),
    (30, "30s"),
    (60, "1m"),
    (120, "2m"),
    (180, "3m"),
    (300, "5m"),
    (600, "10m"),
    (1200, "20m"),
    (1800, "30m"),
    (3600, "60m"),
    (7200, "120m"),
]
POWER_LABELS = {seconds: label for seconds, label in POWER_WINDOWS}
POWER_SECONDS = [seconds for seconds, _ in POWER_WINDOWS]

DISTANCE_CONTEXTS: list[tuple[int, str]] = [
    (1000, "1 km"),
    (1609, "1 mi"),
    (5000, "5 km"),
    (10000, "10 km"),
    (21097, "Media maratón"),
    (42195, "Maratón"),
]
DISTANCE_LABELS = {meters: label for meters, label in DISTANCE_CONTEXTS}

RECORD_NOTIFY_LOOKBACK_DAYS = 21


# ── Small helpers ─────────────────────────────────────────────────────────────


def _num(value: Any) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number else None  # reject NaN


def _mean(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


def _mean_channel(values: Any, *, ignore_zero: bool = False) -> float | None:
    if not isinstance(values, list):
        return None
    clean = [
        number
        for number in (_num(item) for item in values)
        if number is not None and (not ignore_zero or number > 0)
    ]
    return _mean(clean)


def _last_value(values: Any) -> float | None:
    if not isinstance(values, list):
        return None
    for item in reversed(values):
        number = _num(item)
        if number is not None:
            return number
    return None


def _downsample(values: list[Any], max_points: int = 320) -> list[Any]:
    if len(values) <= max_points:
        return values
    stride = max(1, len(values) // max_points)
    sampled = values[::stride]
    if sampled and sampled[-1] != values[-1]:
        sampled.append(values[-1])
    return sampled


# Ventana de comparación del percentil: la más corta con datos suficientes.
PERIOD_DAYS: tuple[int, ...] = (90, 360)
MIN_PERIOD_ACTIVITIES = 10


def _percentile(values: list[float], value: float | None) -> float | None:
    if value is None or not values:
        return None
    below = sum(1 for item in values if item <= value)
    return round(below / len(values) * 100, 1)


def _select_period(
    rows: list[tuple[ActivityEvaluation, ActivityRecord]],
    anchor: date,
) -> tuple[int | None, list[tuple[ActivityEvaluation, ActivityRecord]]]:
    """Elige la ventana de comparación: 90 días, 360 días o histórico.

    Usa la ventana más corta que tenga al menos ``MIN_PERIOD_ACTIVITIES``
    sesiones hasta la fecha de la actividad. Si ninguna llega al mínimo,
    compara contra todo el historial anterior.
    """
    eligible = [row for row in rows if row[1].date <= anchor]
    for days in PERIOD_DAYS:
        cutoff = anchor - timedelta(days=days)
        window = [row for row in eligible if row[1].date >= cutoff]
        if len(window) >= MIN_PERIOD_ACTIVITIES:
            return days, window
    return None, eligible


def _score_label(percentile: float | None) -> str | None:
    if percentile is None:
        return None
    if percentile >= 90:
        return "Excepcional"
    if percentile >= 75:
        return "Muy bueno"
    if percentile >= 50:
        return "Bueno"
    if percentile >= 25:
        return "Normal"
    return "Suave"


def _discipline(activity: ActivityRecord) -> str:
    raw = (activity.activity_type or "").strip().lower()
    if "run" in raw or raw in {"trail_running", "treadmill"}:
        return "running"
    if any(token in raw for token in ("ride", "cycl", "bike", "gravel", "mountain")):
        return "cycling"
    if "swim" in raw:
        return "swimming"
    if any(token in raw for token in ("walk", "hike")):
        return "walking"
    return "other"


# ── Best power / distance extraction ──────────────────────────────────────────


def _compute_best_power(channels: dict) -> dict[str, float]:
    series = _power_series(channels)
    if series is None or len(series) == 0:
        return {}
    best = _best_avg_powers(series, POWER_SECONDS)
    return {
        str(seconds): round(value, 1)
        for seconds, value in best.items()
        if value is not None and value > 0
    }


def _distance_series(channels: dict, activity: ActivityRecord) -> tuple[list[float], list[float]] | None:
    times = channels.get("time")
    distance = channels.get("distance")
    if not isinstance(times, list) or not isinstance(distance, list):
        return None
    length = min(len(times), len(distance))
    if length < 2:
        return None

    stamps: list[float] = []
    meters: list[float] = []
    for index in range(length):
        stamp = _num(times[index])
        meter = _num(distance[index])
        if stamp is None or meter is None:
            continue
        stamps.append(stamp)
        meters.append(meter)
    if len(stamps) < 2:
        return None

    # Normalise units: some devices store km instead of m.
    max_distance = meters[-1]
    reference = _num(activity.distance_meters) or 0
    if max_distance > 0:
        if max_distance < 50 and reference > 500:
            meters = [meter * 1000 for meter in meters]
        elif reference > 0 and max_distance < reference * 0.4 and max_distance < 1000:
            meters = [meter * 1000 for meter in meters]

    if meters[-1] <= 0:
        return None
    return stamps, meters


def _compute_best_distances(channels: dict, activity: ActivityRecord) -> dict[str, float]:
    pair = _distance_series(channels, activity)
    if pair is None:
        return {}
    stamps, meters = pair
    total = meters[-1]
    best: dict[str, float] = {}

    for target, _ in DISTANCE_CONTEXTS:
        if total < target:
            continue
        start = 0
        fastest: float | None = None
        for end in range(len(meters)):
            while start + 1 < end and meters[end] - meters[start + 1] >= target:
                start += 1
            if meters[end] - meters[start] >= target:
                duration = stamps[end] - stamps[start]
                if duration > 0 and (fastest is None or duration < fastest):
                    fastest = duration
        if fastest is not None:
            best[str(target)] = round(fastest, 1)

    return best


def _evaluation_payload(activity: ActivityRecord, stream: ActivityStream | None) -> tuple[dict, dict]:
    if stream is None or not stream.channels:
        return {}, {}
    channels = stream.channels
    best_power = _compute_best_power(channels)
    # Best-distance marks only make sense for foot-based activities; applying
    # them to a ride produces meaningless "1 km in 1:29" records.
    best_distance = (
        _compute_best_distances(channels, activity)
        if _discipline(activity) in {"running", "walking"}
        else {}
    )
    return best_power, best_distance


# ── Evaluation persistence ────────────────────────────────────────────────────


async def refresh_evaluations(
    db: AsyncSession,
    user_id: int,
    activity_ids: list[int] | None = None,
    *,
    recompute: bool = True,
    notify: bool = True,
) -> dict[str, Any]:
    """(Re)compute cached evaluations for the given activities.

    Only the per-activity heavy extraction is limited to ``activity_ids``;
    percentiles, ranks and records are always recomputed for the whole
    discipline from the small evaluation rows.
    """
    stmt = select(ActivityRecord).where(ActivityRecord.user_id == user_id)
    if activity_ids:
        stmt = stmt.where(ActivityRecord.id.in_(activity_ids))
    activities = list((await db.execute(stmt)).scalars().all())
    if not activities:
        return {"updated": 0, "disciplines": []}

    ids = [activity.id for activity in activities]
    streams = {
        stream.activity_id: stream
        for stream in (
            await db.execute(
                select(ActivityStream).where(ActivityStream.activity_id.in_(ids))
            )
        ).scalars().all()
    }
    existing = {
        evaluation.activity_id: evaluation
        for evaluation in (
            await db.execute(
                select(ActivityEvaluation).where(
                    ActivityEvaluation.user_id == user_id,
                    ActivityEvaluation.activity_id.in_(ids),
                )
            )
        ).scalars().all()
    }

    disciplines: set[str] = set()
    for activity in activities:
        discipline = _discipline(activity)
        disciplines.add(discipline)
        best_power, best_distance = _evaluation_payload(activity, streams.get(activity.id))

        evaluation = existing.get(activity.id)
        if evaluation is None:
            evaluation = ActivityEvaluation(
                user_id=user_id,
                activity_id=activity.id,
                discipline=discipline,
            )
            db.add(evaluation)
        evaluation.discipline = discipline
        evaluation.best_power_json = best_power
        evaluation.best_distance_json = best_distance
        evaluation.computed_at = datetime.now(timezone.utc)

    await db.commit()

    if recompute:
        for discipline in sorted(disciplines):
            await recompute_discipline(db, user_id, discipline)

    if notify:
        for discipline in sorted(disciplines):
            try:
                await notify_new_records(db, user_id, discipline)
            except Exception:  # pragma: no cover - notifications must never break sync
                logger.exception("Failed to notify records for user %s (%s)", user_id, discipline)

    return {"updated": len(activities), "disciplines": sorted(disciplines)}


async def refresh_pending_evaluations(
    db: AsyncSession, user_id: int, *, notify: bool = True
) -> dict[str, Any]:
    """Evaluate only activities that are new or changed since the last run.

    This is the hook used after a sync/import: it keeps the work proportional to
    the newly synced activities instead of re-reading every stored stream.
    """
    from sqlalchemy import and_, or_

    stmt = (
        select(ActivityRecord.id)
        .outerjoin(ActivityStream, ActivityStream.activity_id == ActivityRecord.id)
        .outerjoin(
            ActivityEvaluation,
            and_(
                ActivityEvaluation.activity_id == ActivityRecord.id,
                ActivityEvaluation.user_id == ActivityRecord.user_id,
            ),
        )
        .where(
            ActivityRecord.user_id == user_id,
            or_(
                ActivityEvaluation.id.is_(None),
                ActivityRecord.synced_at > ActivityEvaluation.computed_at,
            ),
        )
    )
    activity_ids = [row[0] for row in (await db.execute(stmt)).all()]
    if not activity_ids:
        return {"updated": 0, "disciplines": []}
    return await refresh_evaluations(db, user_id, activity_ids, notify=notify)


async def recompute_discipline(db: AsyncSession, user_id: int, discipline: str) -> int:
    """Recompute score, percentile, rank and records for one discipline."""
    rows = (
        await db.execute(
            select(ActivityEvaluation, ActivityRecord)
            .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
            .where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.discipline == discipline,
            )
        )
    ).all()
    if not rows:
        return 0

    np_values = [(_num(activity.normalized_power_watts) or 0.0) for _, activity in rows]
    tss_values = [(_num(activity.training_load) or 0.0) for _, activity in rows]
    if_values = [(_num(activity.intensity_factor) or 0.0) for _, activity in rows]

    for evaluation, activity in rows:
        p_np = _percentile(np_values, _num(activity.normalized_power_watts) or 0.0) or 0.0
        p_tss = _percentile(tss_values, _num(activity.training_load) or 0.0) or 0.0
        p_if = _percentile(if_values, _num(activity.intensity_factor) or 0.0) or 0.0
        evaluation.score = round(0.5 * p_np + 0.3 * p_tss + 0.2 * p_if, 2)

    score_values = [float(evaluation.score or 0.0) for evaluation, _ in rows]
    for evaluation, _ in rows:
        percentile = _percentile(score_values, float(evaluation.score or 0.0))
        evaluation.percentile = percentile
        evaluation.label = _score_label(percentile)

    ordered = sorted(
        rows,
        key=lambda row: (float(row[0].score or 0.0), row[1].date),
        reverse=True,
    )
    for rank, (evaluation, _) in enumerate(ordered, start=1):
        evaluation.rank = rank
        evaluation.rank_of = len(ordered)

    best_power: dict[str, float] = {}
    best_distance: dict[str, float] = {}
    for evaluation, activity in sorted(rows, key=lambda row: (row[1].date, row[1].id)):
        records: list[dict[str, Any]] = []

        for key, value in (evaluation.best_power_json or {}).items():
            watts = _num(value)
            if watts is None or watts <= 0:
                continue
            previous = best_power.get(key)
            if previous is None:
                best_power[key] = watts
                continue
            if watts > previous + 0.05:
                records.append(
                    {
                        "type": "power",
                        "key": key,
                        "label": POWER_LABELS.get(int(key), f"{key}s"),
                        "value": round(watts, 1),
                        "previous": round(previous, 1),
                        "unit": "W",
                        "delta": round(watts - previous, 1),
                    }
                )
                best_power[key] = watts

        for key, value in (evaluation.best_distance_json or {}).items():
            seconds = _num(value)
            if seconds is None or seconds <= 0:
                continue
            previous = best_distance.get(key)
            if previous is None:
                best_distance[key] = seconds
                continue
            if seconds < previous - 0.5:
                records.append(
                    {
                        "type": "distance",
                        "key": key,
                        "label": DISTANCE_LABELS.get(int(key), f"{int(key)} m"),
                        "value": round(seconds, 1),
                        "previous": round(previous, 1),
                        "unit": "s",
                        "delta": round(previous - seconds, 1),
                    }
                )
                best_distance[key] = seconds

        evaluation.records_json = records
        evaluation.has_records = bool(records)
        evaluation.computed_at = datetime.now(timezone.utc)

    await db.commit()
    return len(rows)


# ── Email notifications ───────────────────────────────────────────────────────


async def _record_recipients(db: AsyncSession, user_id: int) -> list[str]:
    recipients: set[str] = set(settings.coach_email_list)

    athlete = await db.get(User, user_id)
    if athlete and athlete.email:
        recipients.add(athlete.email)

    staff = (
        await db.execute(
            select(User).where(
                User.role.in_([UserRole.admin, UserRole.coach]),
                User.is_active.is_(True),
            )
        )
    ).scalars().all()
    recipients.update(user.email for user in staff if user.email)
    return sorted(recipients)


async def notify_new_records(db: AsyncSession, user_id: int, discipline: str) -> int:
    if not settings.RECORD_NOTIFICATIONS_ENABLED:
        return 0

    cutoff = date.today() - timedelta(days=RECORD_NOTIFY_LOOKBACK_DAYS)
    rows = (
        await db.execute(
            select(ActivityEvaluation, ActivityRecord)
            .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
            .where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.discipline == discipline,
                ActivityEvaluation.has_records.is_(True),
                ActivityEvaluation.notified_at.is_(None),
                ActivityRecord.date >= cutoff,
            )
            .order_by(ActivityRecord.date.asc())
        )
    ).all()
    if not rows:
        return 0

    recipients = await _record_recipients(db, user_id)
    sent = 0
    for evaluation, activity in rows:
        records = evaluation.records_json or []
        if not records:
            continue
        title = f"Nuevo récord en {activity.name or 'tu actividad'}"
        intro = (
            f"Se ha registrado un récord el {activity.date.isoformat()} "
            f"({discipline}). Estos son los mejores registros de la sesión:"
        )
        rows_for_email = [
            (
                record["label"],
                f"{record['value']} {record['unit']} (antes {record['previous']} {record['unit']})",
            )
            for record in records[:12]
        ]
        text = "\n".join(f"- {label}: {value}" for label, value in rows_for_email)
        html = render_notification_html(
            title,
            intro,
            rows_for_email,
            footer=f"Athletic Performance Platform · {settings.APP_PUBLIC_URL}",
        )
        delivered = await send_email(recipients, title, text, html)
        if delivered or not settings.smtp_configured:
            evaluation.notified_at = datetime.now(timezone.utc)
            sent += 1

    await db.commit()
    return sent


# ── Reading helpers ───────────────────────────────────────────────────────────


# ── AI coach reading ─────────────────────────────────────────────────────────


COACH_VERDICTS = {"sin cambios", "ajustar carga", "descanso", "progresar"}

# Subir esta versión invalida las lecturas cacheadas y las regenera con el
# prompt nuevo (las lecturas antiguas no llevan la clave o llevan otra).
COACH_PROMPT_VERSION = 7


# ── Intervalos, pulso y zonas ────────────────────────────────────────────────

_DURATION_TOKEN_RE = re.compile(
    r"^(?:(?P<hours>\d+)h)?(?:(?P<minutes>\d+)m)?(?:(?P<seconds>\d+)s)?$"
)
_INTERVAL_SUMMARY_RE = re.compile(
    r"^(?P<count>\d+)x\s+(?P<duration>[0-9hms]+)\s+(?P<watts>\d+(?:[.,]\d+)?)w$",
    re.IGNORECASE,
)
_ZONE_LABELS = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"]


def _fmt_decimal(value: Any, digits: int = 1) -> str:
    """Número con coma decimal (estilo español)."""
    number = _num(value)
    if number is None:
        return "—"
    return f"{number:.{digits}f}".replace(".", ",")


def _spoken_duration(label: Any) -> str:
    """'30s' → '30 s', '5m' → '5 min' para redactar con naturalidad."""
    value = str(label or "")
    if len(value) > 1 and value[:-1].isdigit():
        unit = value[-1].lower()
        if unit == "s":
            return f"{value[:-1]} s"
        if unit == "m":
            return f"{value[:-1]} min"
        if unit == "h":
            return f"{value[:-1]} h"
    return value


def _discipline_text(discipline: Any) -> str:
    return {
        "cycling": "ciclismo",
        "running": "running",
        "swimming": "natación",
        "walking": "marcha",
    }.get(str(discipline or ""), "tu disciplina")


def _parse_duration_token(value: Any) -> int | None:
    match = _DURATION_TOKEN_RE.fullmatch(str(value or "").strip().replace(" ", ""))
    if not match:
        return None
    total = (
        int(match.group("hours") or 0) * 3600
        + int(match.group("minutes") or 0) * 60
        + int(match.group("seconds") or 0)
    )
    return total or None


def _activity_ftp(activity: ActivityRecord) -> int | None:
    raw = activity.raw_data if isinstance(activity.raw_data, dict) else {}
    for key in ("icu_ftp", "ftp", "threshold_power"):
        value = _num(raw.get(key))
        if value and value > 0:
            return int(round(value))
    np_value = _num(activity.normalized_power_watts)
    intensity = _num(activity.intensity_factor)
    if np_value and intensity and intensity > 0:
        return int(round(np_value / intensity))
    return None


def _interval_summary_rows(activity: ActivityRecord) -> list[dict[str, Any]]:
    """Desglose de intervalos que entrega Intervals.icu ('12x 30s 357w')."""
    raw = activity.raw_data if isinstance(activity.raw_data, dict) else {}
    rows = raw.get("interval_summary")
    if not isinstance(rows, list):
        return []
    parsed: list[dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, str):
            continue
        match = _INTERVAL_SUMMARY_RE.match(row.strip())
        if not match:
            continue
        seconds = _parse_duration_token(match.group("duration"))
        if not seconds:
            continue
        reps = max(1, int(match.group("count") or 1))
        parsed.append(
            {
                "text": row.strip(),
                "reps": reps,
                "seconds": seconds,
                "watts": round(float(match.group("watts").replace(",", ".")), 1),
                "work_seconds": seconds * reps,
            }
        )
    return parsed


def _intervals_context(activity: ActivityRecord, ftp: int | None) -> dict[str, Any] | None:
    """Series estructuradas (repes ≥ 2 y potencia de trabajo) y trabajo/recuperación."""
    rows = _interval_summary_rows(activity)
    if not rows:
        return None
    raw = activity.raw_data if isinstance(activity.raw_data, dict) else {}
    threshold = (ftp or 0) * 0.85
    series = [
        row
        for row in rows
        if row["reps"] >= 2
        and row["seconds"] >= 15
        and (threshold <= 0 or row["watts"] >= threshold)
    ]
    series.sort(key=lambda row: (row["work_seconds"], row["watts"]), reverse=True)

    active_seconds = rest_seconds = None
    splits = raw.get("splitSummaries")
    if isinstance(splits, list):
        for item in splits:
            if not isinstance(item, dict):
                continue
            if item.get("splitType") == "INTERVAL_ACTIVE":
                active_seconds = _num(item.get("duration"))
            elif item.get("splitType") == "INTERVAL_REST":
                rest_seconds = _num(item.get("duration"))

    work_seconds = sum(row["work_seconds"] for row in series)
    weighted_watts = (
        sum(row["watts"] * row["work_seconds"] for row in series) / work_seconds
        if work_seconds > 0
        else None
    )
    best = max(series, key=lambda row: row["watts"]) if series else None

    return {
        "has_series": bool(series),
        "summary_text": [row["text"] for row in rows],
        "series": series[:6],
        "series_count": sum(row["reps"] for row in series),
        "series_work_seconds": round(work_seconds),
        "series_avg_watts": round(weighted_watts, 1) if weighted_watts else None,
        "series_best": best,
        "active_seconds": round(active_seconds) if active_seconds else None,
        "rest_seconds": round(rest_seconds) if rest_seconds else None,
        "rest_ratio": (
            round(rest_seconds / work_seconds, 2)
            if rest_seconds and work_seconds
            else None
        ),
    }


def _power_zone_context(activity: ActivityRecord) -> dict[str, Any] | None:
    raw = activity.raw_data if isinstance(activity.raw_data, dict) else {}
    rows = raw.get("icu_zone_times")
    if not isinstance(rows, list) or not rows:
        return None
    seconds: dict[str, float] = {}
    for item in rows:
        if not isinstance(item, dict):
            continue
        zone = str(item.get("id") or "").strip().upper()
        value = _num(item.get("secs"))
        if zone and value is not None:
            seconds[zone] = seconds.get(zone, 0.0) + value
    total = sum(seconds.values())
    if total <= 0:
        return None
    return {
        "seconds": {key: round(value) for key, value in seconds.items()},
        "pct": {key: round(value / total * 100, 1) for key, value in seconds.items()},
        "total_seconds": round(total),
    }


def _hr_zone_context(activity: ActivityRecord) -> dict[str, Any] | None:
    raw = activity.raw_data if isinstance(activity.raw_data, dict) else {}
    values = raw.get("icu_hr_zone_times")
    if not isinstance(values, list) or len(values) < 5:
        return None
    seconds = [_num(value) or 0.0 for value in values[:7]]
    total = sum(seconds)
    if total <= 0:
        return None
    labels = _ZONE_LABELS[: len(seconds)]
    return {
        "seconds": dict(zip(labels, (round(value) for value in seconds))),
        "pct": {
            label: round(value / total * 100, 1)
            for label, value in zip(labels, seconds)
        },
        "total_seconds": round(total),
    }


def _detect_efforts(
    time: list[Any],
    watts: list[float],
    threshold: float,
    *,
    min_seconds: int = 20,
    end_drop: int = 12,
    merge_gap: int = 15,
) -> list[tuple[int, int]]:
    """Detecta bloques de esfuerzo por encima del umbral (series reales del stream)."""
    times = [float(_num(value) or index) for index, value in enumerate(time)]
    runs: list[tuple[int, int]] = []
    start: int | None = None
    below: int | None = None
    for index, value in enumerate(watts):
        if value >= threshold:
            if start is None:
                start = index
            below = None
        elif start is not None:
            if below is None:
                below = index
            if times[index] - times[below] >= end_drop:
                end = below - 1
                if times[end] - times[start] + 1 >= min_seconds:
                    runs.append((start, end))
                start = None
                below = None
    if start is not None:
        end = len(watts) - 1
        if times[end] - times[start] + 1 >= min_seconds:
            runs.append((start, end))

    merged: list[tuple[int, int]] = []
    for run_start, run_end in runs:
        if merged and times[run_start] - times[merged[-1][1]] <= merge_gap:
            merged[-1] = (merged[-1][0], run_end)
        else:
            merged.append((run_start, run_end))
    return merged


def _series_stream_context(
    channels: dict[str, Any] | None,
    ftp: int | None,
    lthr: float | None,
) -> dict[str, Any] | None:
    """Series detectadas en el stream con su pulso medio, recuperaciones y deriva."""
    if not isinstance(channels, dict):
        return None
    time = channels.get("time")
    watts = channels.get("watts")
    heartrate = channels.get("heartrate")
    if (
        not isinstance(time, list)
        or not isinstance(watts, list)
        or not isinstance(heartrate, list)
        or len(time) < 120
        or len(watts) != len(time)
    ):
        return None

    numeric_watts = [_num(value) or 0.0 for value in watts]
    if ftp:
        threshold = ftp * 1.15
    else:
        positives = sorted(value for value in numeric_watts if value > 0)
        threshold = positives[int(len(positives) * 0.95)] if positives else 0.0
    if threshold <= 0:
        return None

    efforts = _detect_efforts(time, numeric_watts, threshold)
    if len(efforts) < 2:
        return None

    durations: list[float] = []
    powers: list[float] = []
    effort_hr: list[float] = []
    max_hr: float | None = None
    rest_hr: list[float] = []

    for start, end in efforts:
        durations.append(float(time[end]) - float(time[start]) + 1)
        segment = numeric_watts[start : end + 1]
        if segment:
            powers.append(sum(segment) / len(segment))
        hr_segment = [
            value
            for value in (_num(heartrate[index]) for index in range(start, min(end + 1, len(heartrate))))
            if value is not None and value > 0
        ]
        if hr_segment:
            effort_hr.append(sum(hr_segment) / len(hr_segment))
            segment_max = max(hr_segment)
            max_hr = segment_max if max_hr is None else max(max_hr, segment_max)

    for index in range(len(efforts) - 1):
        for sample in range(efforts[index][1] + 1, efforts[index + 1][0]):
            if sample >= len(heartrate):
                break
            value = _num(heartrate[sample])
            if value is not None and value > 0:
                rest_hr.append(value)

    half = len(efforts) // 2
    first_hr = sum(effort_hr[:half]) / half if half and len(effort_hr) >= half else None
    second_hr = (
        sum(effort_hr[half:]) / (len(effort_hr) - half)
        if len(effort_hr) - half > 0
        else None
    )
    first_power = sum(powers[:half]) / half if half and len(powers) >= half else None
    second_power = (
        sum(powers[half:]) / (len(powers) - half)
        if len(powers) - half > 0
        else None
    )

    avg_watts = sum(powers) / len(powers) if powers else None
    avg_hr = sum(effort_hr) / len(effort_hr) if effort_hr else None

    return {
        "count": len(efforts),
        "avg_seconds": round(sum(durations) / len(durations)),
        "avg_watts": round(avg_watts) if avg_watts else None,
        "max_watts": round(max(powers)) if powers else None,
        "avg_hr": round(avg_hr) if avg_hr else None,
        "max_hr": round(max_hr) if max_hr else None,
        "rest_hr": round(sum(rest_hr) / len(rest_hr)) if rest_hr else None,
        "pct_ftp": round(avg_watts / ftp * 100) if avg_watts and ftp else None,
        "hr_pct_lthr": round(avg_hr / lthr * 100) if avg_hr and lthr else None,
        "hr_drift_bpm": (
            round(second_hr - first_hr, 1)
            if first_hr is not None and second_hr is not None
            else None
        ),
        "power_drift_pct": (
            round((second_power / first_power - 1) * 100, 1)
            if first_power and second_power
            else None
        ),
    }


def _period_text(days: Any) -> str:
    """Texto legible de la ventana de comparación del percentil."""
    try:
        value = int(days) if days is not None else None
    except (TypeError, ValueError):
        value = None
    if value is None:
        return "todo el historial"
    return f"los últimos {value} días"


def _best_power_window(report: dict[str, Any]) -> dict[str, Any] | None:
    """Ventana de potencia con mejor percentil (para el resumen determinista)."""
    candidates = [
        item
        for item in (report.get("power") or [])
        if item.get("value") is not None and item.get("percentile") is not None
    ]
    if not candidates:
        return None
    return max(candidates, key=lambda item: float(item["percentile"]))


def _record_description(record: dict[str, Any]) -> str:
    label = str(record.get("label") or record.get("key") or "")
    value = _num(record.get("value"))
    if record.get("type") == "distance":
        return f"{label} en {_format_duration(value) or value}"
    if value is None:
        return label
    return f"{value:g} W en {label}"


def _fallback_coach_reading(
    report: dict[str, Any],
    load: dict[str, Any],
    series: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Deterministic reading used when the AI is unavailable or fails.

    Explica el percentil, compara la curva de potencia por duraciones con su
    puesto en la ventana, resume las series detectadas y contextualiza el pulso.
    """
    records = report.get("records") or []
    percentile = _num(report.get("percentile"))
    context = report.get("context") or {}
    np_percentile = _num(context.get("np_percentile"))
    tss_percentile = _num(context.get("tss_percentile"))
    ratio = _num(load.get("load_ratio"))
    period_days = report.get("period_days")
    period_txt = _period_text(period_days)
    rank = report.get("rank")
    rank_of = report.get("rank_of")
    window_sessions = rank_of or report.get("period_activities") or context.get("peer_count")
    rank_txt = f"puesto {rank} de {rank_of}" if rank and rank_of else None
    power = [item for item in (report.get("power") or []) if _num(item.get("value")) is not None]
    hr = report.get("hr") or {}
    intervals = report.get("intervals") or {}
    best_window = _best_power_window(report)

    if records:
        headline = f"{_record_description(records[0])}: nuevo récord absoluto"
    elif percentile is not None:
        bits: list[str] = []
        if best_window is not None:
            bits.append(
                f"{_spoken_duration(best_window['label'])} de "
                f"{round(float(best_window['value']))} W"
            )
        if series and series.get("count"):
            bits.append(
                f"{series['count']} × {series['avg_seconds']} s a "
                f"{round(series.get('avg_watts') or 0)} W"
            )
        suffix = f": {' y '.join(bits)}" if bits else ""
        position = f", {rank_txt}" if rank_txt else ""
        window = f" en {period_txt}" if period_days is not None else ""
        headline = f"Ranking {_fmt_decimal(percentile)}{position}{window}{suffix}"
    else:
        headline = "Sesión completada con datos suficientes para evaluar tu progreso"

    bullets: list[str] = []

    # 1) Qué significa el ranking y cómo se calcula.
    if percentile is not None:
        sessions_txt = (
            f"tus {window_sessions} sesiones" if window_sessions else "tus sesiones"
        )
        line = (
            f"Ranking {_fmt_decimal(percentile)}: superas al {_fmt_decimal(percentile)} % "
            f"de {sessions_txt} de "
            f"{_discipline_text(report.get('discipline'))} de {period_txt}"
        )
        if rank_txt:
            line += f" ({rank_txt})"
        line += ". Se calcula con NP, TSS e IF"
        extras: list[str] = []
        if np_percentile is not None:
            extras.append(f"NP ranking {_fmt_decimal(np_percentile)}")
        if tss_percentile is not None:
            extras.append(f"TSS ranking {_fmt_decimal(tss_percentile)}")
        if extras:
            line += "; " + ", ".join(extras)
        bullets.append(line + ".")
    elif np_percentile is not None:
        bullets.append(
            f"Potencia normalizada: ranking {_fmt_decimal(np_percentile)} en {period_txt}"
        )

    # 2) Curva de potencia: cada duración con su puesto en la ventana.
    if power:
        by_label = {str(item.get("label")): item for item in power}
        parts: list[str] = []
        for focus_label in ("5s", "30s", "5m", "20m"):
            item = by_label.get(focus_label)
            value = _num(item.get("value")) if item else None
            if value is None:
                continue
            place = ""
            if item and item.get("rank") and item.get("rank_of"):
                place = f" ({item['rank']}º/{item['rank_of']})"
            parts.append(f"{_spoken_duration(focus_label)} {round(value)} W{place}")
        ranked = [
            item
            for item in (by_label.get(label) for label in ("5s", "30s", "5m", "20m"))
            if item and item.get("rank") and item.get("rank_of")
        ]
        if parts:
            line = (
                "Curva de potencia vs "
                + ("el histórico" if period_days is None else f"{period_days} d")
                + ": "
                + ", ".join(parts)
            )
            if ranked:
                strong = min(ranked, key=lambda item: item["rank"])
                weak = max(ranked, key=lambda item: item["rank"])
                if strong.get("label") != weak.get("label"):
                    line += (
                        f". Fuerte en {_spoken_duration(strong['label'])} "
                        f"y flojo en {_spoken_duration(weak['label'])}"
                    )
                strong_value = _num(strong.get("value"))
                median_value = _num(strong.get("median"))
                if strong_value and median_value:
                    line += (
                        f" ({_spoken_duration(strong['label'])}: "
                        f"+{round((strong_value / median_value - 1) * 100)} %"
                        " sobre la mediana)"
                    )
            bullets.append(line + ".")

    # 3) Series detectadas y contexto de pulso/eficiencia.
    series_line: str | None = None
    if series and series.get("count"):
        series_line = (
            f"Series: {series['count']} × {series['avg_seconds']} s a "
            f"{round(series.get('avg_watts') or 0)} W"
        )
        if series.get("pct_ftp"):
            series_line += f" ({series['pct_ftp']} % FTP)"
        if series.get("avg_hr"):
            series_line += f"; FC media {series['avg_hr']} bpm"
            if series.get("hr_pct_lthr"):
                series_line += f" ({series['hr_pct_lthr']} % LTHR)"
            if series.get("hr_drift_bpm") is not None:
                series_line += f", deriva {series['hr_drift_bpm']:+.0f} bpm"
        if series.get("rest_hr"):
            series_line += f"; recuperación a {series['rest_hr']} bpm"
    elif intervals.get("series_count"):
        first = (intervals.get("series") or [{}])[0]
        series_line = (
            f"Series: {intervals['series_count']} repeticiones de "
            f"{first.get('seconds')} s a {round(_num(first.get('watts')) or 0)} W"
        )
        if intervals.get("rest_seconds"):
            series_line += f" con {intervals['rest_seconds']} s de recuperación total"

    if series_line:
        if hr.get("ef") is not None:
            series_line += f". EF {_fmt_decimal(hr['ef'], 2)}"
            if hr.get("ef_percentile") is not None:
                series_line += f" (ranking {_fmt_decimal(hr['ef_percentile'])})"
        if hr.get("decoupling_pct") is not None:
            series_line += f"; Pw:HR {_fmt_decimal(hr['decoupling_pct'])} %"
        bullets.append(series_line + ".")
    elif hr.get("avg") is not None:
        line = f"Pulso: FC media {round(float(hr['avg']))} bpm"
        if hr.get("percentile") is not None:
            line += f" (ranking {_fmt_decimal(hr['percentile'])})"
        if hr.get("lthr"):
            line += f", {round(float(hr['avg']) / float(hr['lthr']) * 100)} % LTHR"
        if hr.get("ef") is not None:
            line += f"; EF {_fmt_decimal(hr['ef'], 2)}"
        if hr.get("decoupling_pct") is not None:
            line += f"; Pw:HR {_fmt_decimal(hr['decoupling_pct'])} %"
        bullets.append(line + ".")

    # 4) Carga de los últimos 14 días frente a los 14 anteriores.
    if ratio is not None:
        recent = load.get("last_14d_tss")
        previous = load.get("previous_14d_tss")
        if ratio >= 1.35:
            prefix = "Carga en subida"
        elif ratio <= 0.65:
            prefix = "Carga contenida"
        else:
            prefix = "Carga estable"
        if recent is not None and previous is not None:
            bullets.append(
                f"{prefix}: {recent:g} TSS en los últimos 14 días frente a {previous:g} "
                f"en los 14 anteriores (ratio {_fmt_decimal(ratio, 2)})."
            )
        else:
            bullets.append(
                f"{prefix}: ratio {_fmt_decimal(ratio, 2)} entre los últimos 14 días "
                "y los 14 anteriores"
            )
    elif tss_percentile is not None:
        bullets.append(
            f"Carga de la sesión: ranking {_fmt_decimal(tss_percentile)} en {period_txt}"
        )

    if ratio is not None and ratio >= 1.55:
        verdict = "descanso"
    elif percentile is not None and percentile >= 65 and (ratio is None or ratio < 1.2):
        verdict = "progresar"
    elif percentile is not None and percentile < 35:
        verdict = "ajustar carga"
    else:
        verdict = "sin cambios"

    if records:
        badge = "Has logrado un nuevo récord absoluto con una ejecución muy limpia y constante."
    elif verdict == "descanso":
        badge = "Sesión sólida, pero la fatiga acumulada pide bajar el pie antes de seguir progresando."
    elif verdict == "progresar":
        badge = "Buen momento para subir un poco la carga y consolidar la progresión."
    else:
        badge = "Trabajo consistente: mantén el plan y cuida la recuperación."

    return {
        "headline": headline,
        "bullets": bullets[:4],
        "verdict": verdict,
        "badge": badge,
        "record": bool(records),
        "ai": False,
    }


def _parse_json_object(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        value = json.loads(cleaned)
        return value if isinstance(value, dict) else None
    except (TypeError, ValueError):
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            return None
        try:
            value = json.loads(match.group(0))
            return value if isinstance(value, dict) else None
        except (TypeError, ValueError):
            return None


def _no_percentil(text: str) -> str:
    """Sustituye 'percentil' por 'ranking' en los textos visibles."""
    return re.sub(
        r"percentil",
        lambda match: "Ranking" if match.group(0)[0].isupper() else "ranking",
        text,
        flags=re.IGNORECASE,
    )


def _clean_coach_reading(payload: dict[str, Any] | None, fallback: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        return fallback

    def text(key: str, fallback_value: str, limit: int) -> str:
        value = str(payload.get(key) or "").strip()
        return value[:limit] if value else fallback_value

    raw_bullets = payload.get("bullets")
    bullets = [
        str(item).strip()[:240]
        for item in raw_bullets
        if isinstance(item, (str, int, float)) and str(item).strip()
    ] if isinstance(raw_bullets, list) else []

    verdict = str(payload.get("verdict") or "").strip().lower()
    if verdict not in COACH_VERDICTS:
        verdict = fallback["verdict"]

    return {
        "headline": _no_percentil(text("headline", fallback["headline"], 180)),
        "bullets": [
            _no_percentil(item) for item in (bullets[:4] or fallback["bullets"])
        ],
        "verdict": verdict,
        "badge": _no_percentil(text("badge", fallback["badge"], 220)),
        "record": fallback["record"],
        "ai": True,
    }


async def _training_load_context(db: AsyncSession, user_id: int, activity_date: date) -> dict[str, Any]:
    window_start = activity_date - timedelta(days=27)
    rows = (
        await db.execute(
            select(ActivityRecord.date, ActivityRecord.training_load).where(
                ActivityRecord.user_id == user_id,
                ActivityRecord.date >= window_start,
                ActivityRecord.date <= activity_date,
            )
        )
    ).all()
    recent_start = activity_date - timedelta(days=13)
    previous_start = activity_date - timedelta(days=27)
    recent = sum(_num(tss) or 0.0 for day, tss in rows if day >= recent_start)
    previous = sum(_num(tss) or 0.0 for day, tss in rows if previous_start <= day < recent_start)
    ratio = round(recent / previous, 2) if previous > 0 else None
    return {
        "last_14d_tss": round(recent, 1),
        "previous_14d_tss": round(previous, 1),
        "load_ratio": ratio,
    }


async def _ai_coach_reading(
    db: AsyncSession,
    user_id: int,
    report: dict[str, Any],
    fallback: dict[str, Any],
    load: dict[str, Any],
    series: dict[str, Any] | None = None,
) -> dict[str, Any]:
    context = {
        "actividad": report.get("activity"),
        "disciplina": report.get("discipline"),
        "evaluacion_relativa": {
            "percentil": report.get("percentile"),
            "etiqueta": report.get("label"),
            "posicion": report.get("rank"),
            "de": report.get("rank_of"),
            "score": report.get("score"),
            "ventana_dias": report.get("period_days"),
            "ventana_sesiones": report.get("period_activities"),
            "ventana_texto": _period_text(report.get("period_days")),
            "explicacion": (
                "El ranking (valor 0-100) es el porcentaje de tus sesiones de la misma "
                "disciplina, dentro de la ventana, que quedan por debajo de esta sesión. "
                "Se calcula con un score que combina NP, TSS e IF."
            ),
        },
        "records": report.get("records") or [],
        "curva_potencia": [
            {
                "duracion": item.get("label"),
                "definicion": (
                    f"mejor media de potencia sostenida durante {item.get('label')} "
                    "dentro de la sesión (no es un rango de fechas)"
                ),
                "vatios": item.get("value"),
                "puesto": item.get("rank"),
                "de": item.get("rank_of"),
                "percentil": item.get("percentile"),
                "mejor_en_la_ventana": item.get("best"),
                "mediana_en_la_ventana": item.get("median"),
                "vs_mediana_pct": item.get("vs_median_pct"),
            }
            for item in (report.get("power") or [])
            if item.get("value") is not None and item.get("percentile") is not None
        ],
        "pulso": report.get("hr") or {},
        "zonas": report.get("zones") or {},
        "series_detectadas": series
        or {
            "fuente": "interval_summary",
            **(report.get("intervals") or {}),
        },
        "ftp": report.get("ftp"),
        "contexto_ventana": report.get("context") or {},
        "carga_14_dias": load,
    }
    system = (
        "Eres 'Coach IA', entrenador experto de ciclismo y running. Escribes en español, "
        "cercano pero profesional, y basas cada afirmación en los datos recibidos.\n"
        "Devuelve SOLO un objeto JSON válido, sin markdown, con esta forma exacta:\n"
        '{"headline": "...", "bullets": ["...", "...", "...", "..."], "verdict": "sin cambios", "badge": "..."}\n'
        "Reglas de redacción (obligatorias):\n"
        "- RANKING: explícalo siempre y NUNCA uses la palabra 'percentil' en la salida. "
        "Ejemplo: 'Ranking 85,5: superas al 85,5 % de tus 69 sesiones de ciclismo de los "
        "últimos 90 días (puesto 11 de 69)'. Indica que se calcula con NP, TSS e IF. Usa "
        "ventana_texto, posicion y de; si ventana_dias es null, di 'sobre todo el historial'.\n"
        "- CURVA DE POTENCIA: las duraciones (1s, 5s, 30s, 1m, 5m, 20m...) son la mejor "
        "media sostenida dentro de la sesión, no fechas. Compara al menos 3 duraciones con "
        "su puesto y la mediana de la ventana, por ejemplo '30 s: 428 W, puesto 7 de 69 y "
        "+45 % sobre la mediana de 295 W'. Señala el punto fuerte (mejor puesto) y el débil "
        "(peor puesto) para describir el perfil de potencia. El campo 'de' puede ser menor "
        "que ventana_sesiones porque solo cuentan las sesiones con datos de esa duración.\n"
        "- SERIES: si series_detectadas.count > 0, describe cuántas series, de qué duración, "
        "vatios medios, % de FTP, FC media, % de LTHR, recuperaciones y deriva cardiaca "
        "(hr_drift_bpm). Si no hay series claras, dilo y apóyate en la curva de potencia.\n"
        "- PULSO Y VATIOS: contextualiza la FC media frente a LTHR y FC máxima, la eficiencia "
        "(EF = NP/FC) y el desacople Pw:HR; usa las zonas solo si aportan algo.\n"
        "- CARGA: siempre los últimos 14 días frente a los 14 anteriores, con ambos TSS y el ratio.\n"
        "- Cada cifra lleva su referencia temporal. Usa coma decimal (85,5) y no inventes "
        "duraciones, vatios, TSS, récords ni puestos que no aparezcan en el contexto.\n"
        "- headline: máximo 110 caracteres; incluye el ranking con su puesto y la mejor "
        "marca de la curva de potencia (ejemplo: 'Ranking 85,5 (11 de 69): 30 s de 428 W, "
        "puesto 7').\n"
        "- bullets: exactamente 4, máximo 210 caracteres cada uno. Cubre en este orden: "
        "(1) ranking explicado, (2) curva de potencia con puestos, (3) series y pulso, "
        "(4) carga de 14 días.\n"
        "- verdict: exactamente uno de: 'sin cambios', 'ajustar carga', 'descanso', 'progresar'.\n"
        "- badge: una frase motivadora o de consejo, máximo 150 caracteres.\n"
    )
    messages = [
        {"role": "system", "content": system},
        {
            "role": "user",
            "content": "Contexto de la sesión:\n"
            + json.dumps(context, ensure_ascii=False, default=str),
        },
    ]
    try:
        from app.modules.ai_chat.service import _call_ai_api, _resolve_ai_config

        api_key, model, base_url = await _resolve_ai_config(db, user_id)
        response = await _call_ai_api(messages, api_key, model, base_url)
        content = ((response.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
        return _clean_coach_reading(_parse_json_object(content), fallback)
    except Exception:
        logger.exception("AI coach reading failed for user %s", user_id)
        return fallback


async def get_coach_reading(
    db: AsyncSession,
    user_id: int,
    activity_id: int,
    *,
    refresh: bool = False,
) -> dict[str, Any] | None:
    """Return (and cache) the AI 'Lectura del coach' for one activity."""
    report = await get_activity_report(db, user_id, activity_id)
    if report is None:
        return None

    evaluation = (
        await db.execute(
            select(ActivityEvaluation).where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.activity_id == activity_id,
            )
        )
    ).scalar_one_or_none()

    if (
        evaluation
        and not refresh
        and evaluation.coach_reading_json
        and evaluation.coach_reading_json.get("prompt_version") == COACH_PROMPT_VERSION
    ):
        cached = dict(evaluation.coach_reading_json)
        cached["activity_id"] = activity_id
        cached["date"] = report["activity"]["date"]
        cached["activity_name"] = report["activity"].get("name")
        cached["generated_at"] = (
            evaluation.coach_reading_at.isoformat() if evaluation.coach_reading_at else None
        )
        return cached

    activity_date = date.fromisoformat(str(report["activity"]["date"])[:10])
    load = await _training_load_context(db, user_id, activity_date)

    # Series reales del stream (potencia + pulso) para contextualizar la lectura.
    activity = await db.get(ActivityRecord, activity_id)
    channels = (
        await db.execute(
            select(ActivityStream.channels).where(ActivityStream.activity_id == activity_id)
        )
    ).scalar_one_or_none()
    lthr = None
    if activity is not None and isinstance(activity.raw_data, dict):
        lthr = _num(activity.raw_data.get("lthr")) or _num(activity.raw_data.get("icu_lthr"))
    series = _series_stream_context(
        channels if isinstance(channels, dict) else None,
        _activity_ftp(activity) if activity is not None else None,
        lthr,
    )

    fallback = _fallback_coach_reading(report, load, series)
    reading = await _ai_coach_reading(db, user_id, report, fallback, load, series)
    reading["prompt_version"] = COACH_PROMPT_VERSION

    now = datetime.now(timezone.utc)
    reading["activity_id"] = activity_id
    reading["date"] = report["activity"]["date"]
    reading["activity_name"] = report["activity"].get("name")
    reading["generated_at"] = now.isoformat()
    if evaluation is not None:
        evaluation.coach_reading_json = {
            key: value
            for key, value in reading.items()
            if key not in {"activity_id", "generated_at", "date", "activity_name"}
        }
        evaluation.coach_reading_at = now
        await db.commit()
    return reading


def _evaluation_dict(evaluation: ActivityEvaluation, activity: ActivityRecord) -> dict[str, Any]:
    return {
        "activity_id": activity.id,
        "date": activity.date.isoformat(),
        "name": activity.name,
        "activity_type": activity.activity_type,
        "discipline": evaluation.discipline,
        "distance_meters": _num(activity.distance_meters),
        "moving_time_seconds": activity.moving_time_seconds,
        "avg_power_watts": _num(activity.avg_power_watts),
        "normalized_power_watts": _num(activity.normalized_power_watts),
        "training_load": _num(activity.training_load),
        "score": _num(evaluation.score),
        "percentile": _num(evaluation.percentile),
        "label": evaluation.label,
        "rank": evaluation.rank,
        "rank_of": evaluation.rank_of,
        "has_records": evaluation.has_records,
        "records": evaluation.records_json or [],
        "best_power": evaluation.best_power_json or {},
        "best_distance": evaluation.best_distance_json or {},
    }


def _format_duration(seconds: float | None) -> str | None:
    if seconds is None:
        return None
    total = int(round(seconds))
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


async def get_summary(db: AsyncSession, user_id: int, days: int = 90) -> dict[str, Any]:
    cutoff = date.today() - timedelta(days=days)
    activities = (
        await db.execute(
            select(ActivityRecord)
            .where(ActivityRecord.user_id == user_id, ActivityRecord.date >= cutoff)
            .order_by(ActivityRecord.date.desc())
        )
    ).scalars().all()

    totals = {
        "activities": len(activities),
        "distance_km": round(sum((_num(a.distance_meters) or 0) for a in activities) / 1000, 1),
        "hours": round(sum((a.moving_time_seconds or 0) for a in activities) / 3600, 1),
        "tss": round(sum((_num(a.training_load) or 0) for a in activities), 1),
        "kilojoules": round(sum((_num(a.kilojoules) or 0) for a in activities), 1),
    }

    by_discipline: dict[str, int] = {}
    for activity in activities:
        key = _discipline(activity)
        by_discipline[key] = by_discipline.get(key, 0) + 1

    recent_rows = (
        await db.execute(
            select(ActivityEvaluation, ActivityRecord)
            .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
            .where(ActivityEvaluation.user_id == user_id)
            .order_by(ActivityRecord.date.desc())
            .limit(8)
        )
    ).all()
    recent = [_evaluation_dict(evaluation, activity) for evaluation, activity in recent_rows]

    record_rows = (
        await db.execute(
            select(ActivityEvaluation, ActivityRecord)
            .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
            .where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.has_records.is_(True),
                ActivityRecord.date >= cutoff,
            )
            .order_by(ActivityRecord.date.desc())
            .limit(6)
        )
    ).all()
    recent_records = [
        {"activity_id": activity.id, "date": activity.date.isoformat(), "name": activity.name, **record}
        for evaluation, activity in record_rows
        for record in (evaluation.records_json or [])
    ][:10]

    best_power = await _best_power_board(db, user_id, {"cycling"}, days=None)
    return {
        "period_days": days,
        "totals": totals,
        "by_discipline": by_discipline,
        "recent_evaluations": recent,
        "recent_records": recent_records,
        "best_power": best_power[:8],
    }


async def _best_power_board(
    db: AsyncSession,
    user_id: int,
    disciplines: set[str],
    *,
    days: int | None,
) -> list[dict[str, Any]]:
    stmt = (
        select(ActivityEvaluation, ActivityRecord)
        .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
        .where(
            ActivityEvaluation.user_id == user_id,
            ActivityEvaluation.discipline.in_(disciplines),
        )
    )
    if days is not None:
        stmt = stmt.where(ActivityRecord.date >= date.today() - timedelta(days=days))
    rows = (await db.execute(stmt)).all()

    board: list[dict[str, Any]] = []
    for seconds, label in POWER_WINDOWS:
        key = str(seconds)
        best_value: float | None = None
        best_activity: ActivityRecord | None = None
        for evaluation, activity in rows:
            value = _num((evaluation.best_power_json or {}).get(key))
            if value is not None and (best_value is None or value > best_value):
                best_value = value
                best_activity = activity
        if best_value is None or best_activity is None:
            continue
        board.append(
            {
                "type": "power",
                "key": key,
                "label": label,
                "value": round(best_value, 1),
                "unit": "W",
                "activity_id": best_activity.id,
                "date": best_activity.date.isoformat(),
                "name": best_activity.name,
            }
        )
    return board


async def get_record_board(
    db: AsyncSession,
    user_id: int,
    *,
    discipline: str = "cycling",
    days: int = 365,
) -> dict[str, Any]:
    rows = (
        await db.execute(
            select(ActivityEvaluation, ActivityRecord)
            .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
            .where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.discipline == discipline,
            )
            .order_by(ActivityRecord.date.desc())
        )
    ).all()
    cutoff = date.today() - timedelta(days=days)

    power: list[dict[str, Any]] = []
    distance: list[dict[str, Any]] = []
    for seconds, label in POWER_WINDOWS:
        key = str(seconds)
        power.append(
            _board_row(
                rows, key, label, "power", "W", cutoff, higher_is_better=True
            )
        )
    for meters, label in DISTANCE_CONTEXTS:
        key = str(meters)
        distance.append(
            _board_row(
                rows, key, label, "distance", "s", cutoff, higher_is_better=False
            )
        )

    recent_records = [
        {"activity_id": activity.id, "date": activity.date.isoformat(), "name": activity.name, **record}
        for evaluation, activity in rows
        for record in (evaluation.records_json or [])
    ][:25]

    return {
        "discipline": discipline,
        "period_days": days,
        "power": power,
        "distance": distance,
        "recent_records": recent_records,
    }


def _board_row(
    rows: list,
    key: str,
    label: str,
    kind: str,
    unit: str,
    cutoff: date,
    *,
    higher_is_better: bool,
) -> dict[str, Any]:
    field = "best_power_json" if kind == "power" else "best_distance_json"
    all_time_value: float | None = None
    all_time_activity: ActivityRecord | None = None
    period_value: float | None = None
    period_activity: ActivityRecord | None = None

    for evaluation, activity in rows:
        value = _num((getattr(evaluation, field) or {}).get(key))
        if value is None:
            continue
        better = (
            (lambda current: value > current)
            if higher_is_better
            else (lambda current: value < current)
        )

        if all_time_value is None or better(all_time_value):
            all_time_value = value
            all_time_activity = activity

        if activity.date >= cutoff and (period_value is None or better(period_value)):
            period_value = value
            period_activity = activity

    def pack(value: float | None, activity: ActivityRecord | None) -> dict[str, Any] | None:
        if value is None or activity is None:
            return None
        return {
            "value": round(value, 1),
            "display": _format_duration(value) if kind == "distance" else f"{round(value)} {unit}",
            "activity_id": activity.id,
            "date": activity.date.isoformat(),
            "name": activity.name,
        }

    return {
        "type": kind,
        "key": key,
        "label": label,
        "unit": unit,
        "all_time": pack(all_time_value, all_time_activity),
        "period": pack(period_value, period_activity),
    }


async def get_activity_report(
    db: AsyncSession, user_id: int, activity_id: int
) -> dict[str, Any] | None:
    activity = await db.get(ActivityRecord, activity_id)
    if activity is None or activity.user_id != user_id:
        return None

    evaluation = (
        await db.execute(
            select(ActivityEvaluation).where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.activity_id == activity_id,
            )
        )
    ).scalar_one_or_none()

    if evaluation is None:
        await refresh_evaluations(db, user_id, [activity_id], notify=False)
        evaluation = (
            await db.execute(
                select(ActivityEvaluation).where(
                    ActivityEvaluation.user_id == user_id,
                    ActivityEvaluation.activity_id == activity_id,
                )
            )
        ).scalar_one_or_none()

    discipline = evaluation.discipline if evaluation else _discipline(activity)
    all_peers = (
        await db.execute(
            select(ActivityEvaluation, ActivityRecord)
            .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
            .where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.discipline == discipline,
            )
        )
    ).all()
    # Percentil/TOP calculados sobre 90 días, 360 días o histórico.
    period_days, peers = _select_period(all_peers, activity.date)

    power_context: list[dict[str, Any]] = []
    for seconds, label in POWER_WINDOWS:
        key = str(seconds)
        own = _num((evaluation.best_power_json or {}).get(key)) if evaluation else None
        peer_values = [
            _num((peer_eval.best_power_json or {}).get(key))
            for peer_eval, _ in peers
            if peer_eval.activity_id != activity_id
        ]
        clean = [value for value in peer_values if value is not None]
        best_value = max(clean) if clean else None
        median_value = round(median(clean), 1) if clean else None
        rank = 1 + sum(1 for value in clean if value > own) if own is not None else None
        rank_of = len(clean) + (1 if own is not None else 0)
        power_context.append(
            {
                "label": label,
                "key": key,
                "value": own,
                "best": best_value,
                "median": median_value,
                "percentile": _percentile(clean, own),
                "rank": rank,
                "rank_of": rank_of if own is not None else None,
                "vs_median_pct": (
                    round((own / median_value - 1) * 100, 1)
                    if own is not None and median_value
                    else None
                ),
                "vs_best_pct": (
                    round((own / best_value - 1) * 100, 1)
                    if own is not None and best_value
                    else None
                ),
                "delta": round(own - best_value, 1) if own is not None and best_value else None,
                "unit": "W",
            }
        )

    distance_context: list[dict[str, Any]] = []
    for meters, label in (DISTANCE_CONTEXTS if discipline in {"running", "walking"} else []):
        key = str(meters)
        own = _num((evaluation.best_distance_json or {}).get(key)) if evaluation else None
        peer_values = [
            _num((peer_eval.best_distance_json or {}).get(key))
            for peer_eval, _ in peers
            if peer_eval.activity_id != activity_id
        ]
        clean = [value for value in peer_values if value is not None]
        distance_context.append(
            {
                "label": label,
                "key": key,
                "value": own,
                "value_display": _format_duration(own),
                "best": min(clean) if clean else None,
                "best_display": _format_duration(min(clean)) if clean else None,
                "median": _format_duration(round(median(clean), 1)) if clean else None,
                "percentile": _percentile([-value for value in clean], -own) if own is not None and clean else None,
                "unit": "s",
            }
        )

    own_np = _num(activity.normalized_power_watts)
    own_tss = _num(activity.training_load)
    peer_np = [_num(peer.normalized_power_watts) for _, peer in peers if peer.id != activity_id]
    peer_tss = [_num(peer.training_load) for _, peer in peers if peer.id != activity_id]
    clean_np = [value for value in peer_np if value is not None]
    clean_tss = [value for value in peer_tss if value is not None]

    # Pulso y eficiencia frente a la misma ventana de comparación.
    raw = activity.raw_data if isinstance(activity.raw_data, dict) else {}
    own_hr = _num(activity.avg_heart_rate)
    peer_hr = [_num(peer.avg_heart_rate) for _, peer in peers if peer.id != activity_id]
    clean_hr = [value for value in peer_hr if value is not None]
    own_ef = _num(activity.efficiency_factor)
    peer_ef = [_num(peer.efficiency_factor) for _, peer in peers if peer.id != activity_id]
    clean_ef = [value for value in peer_ef if value is not None]
    ftp_value = _activity_ftp(activity)
    hr_context = {
        "avg": own_hr,
        "max": _num(raw.get("maxHR")) or _num(raw.get("max_hr")),
        "lthr": _num(raw.get("lthr")) or _num(raw.get("icu_lthr")),
        "athlete_max": _num(raw.get("athlete_max_hr")),
        "percentile": _percentile(clean_hr, own_hr),
        "median": round(median(clean_hr), 1) if clean_hr else None,
        "ef": own_ef,
        "ef_percentile": _percentile(clean_ef, own_ef),
        "ef_median": round(median(clean_ef), 2) if clean_ef else None,
        "decoupling_pct": _num(raw.get("decoupling")),
        "watts_per_bpm": _num(raw.get("icu_power_hr")),
    }

    # Percentil y ranking dentro de la ventana elegida (no de todo el historial).
    own_score = float(evaluation.score) if evaluation and evaluation.score is not None else None
    score_values = [float(peer_eval.score) for peer_eval, _ in peers if peer_eval.score is not None]
    percentile = _percentile(score_values, own_score)
    label = _score_label(percentile)
    rank: int | None = None
    rank_of: int | None = None
    if own_score is not None:
        rank = 1 + sum(1 for peer_eval, _ in peers if float(peer_eval.score or 0.0) > own_score)
        rank_of = len(peers)

    return {
        "activity": {
            "id": activity.id,
            "date": activity.date.isoformat(),
            "name": activity.name,
            "activity_type": activity.activity_type,
            "distance_meters": _num(activity.distance_meters),
            "moving_time_seconds": activity.moving_time_seconds,
        },
        "discipline": discipline,
        "score": own_score,
        "percentile": percentile,
        "label": label,
        "rank": rank,
        "rank_of": rank_of,
        "period_days": period_days,
        "period_activities": len(peers),
        "records": evaluation.records_json if evaluation else [],
        "has_records": evaluation.has_records if evaluation else False,
        "power": power_context,
        "distance": distance_context,
        "ftp": ftp_value,
        "hr": hr_context,
        "zones": {
            "power": _power_zone_context(activity),
            "hr": _hr_zone_context(activity),
        },
        "intervals": _intervals_context(activity, ftp_value),
        "context": {
            "np_percentile": _percentile(clean_np, own_np),
            "tss_percentile": _percentile(clean_tss, own_tss),
            "peer_count": len(peers),
            "peer_np_median": round(median(clean_np), 1) if clean_np else None,
            "peer_tss_median": round(median(clean_tss), 1) if clean_tss else None,
        },
    }


# ── Pedalling dynamics ────────────────────────────────────────────────────────


def _pedal_activity_summary(channels: dict) -> dict[str, float | None] | None:
    left_smoothness = _mean_channel(channels.get("left_pedal_smoothness"))
    right_smoothness = _mean_channel(channels.get("right_pedal_smoothness"))
    left_torque = _mean_channel(channels.get("left_torque_effectiveness"))
    right_torque = _mean_channel(channels.get("right_torque_effectiveness"))
    balance = _mean_channel(channels.get("left_right_balance"), ignore_zero=True)

    if all(
        value is None
        for value in (left_smoothness, right_smoothness, left_torque, right_torque, balance)
    ):
        return None

    smoothness_values = [v for v in (left_smoothness, right_smoothness) if v is not None]
    torque_values = [v for v in (left_torque, right_torque) if v is not None]
    smoothness = _mean(smoothness_values)
    torque = _mean(torque_values)
    efficiency = (
        round(smoothness * torque / 100, 2)
        if smoothness is not None and torque is not None
        else None
    )
    return {
        "left_smoothness": left_smoothness,
        "right_smoothness": right_smoothness,
        "smoothness": smoothness,
        "left_torque": left_torque,
        "right_torque": right_torque,
        "torque": torque,
        "balance_left": balance,
        "balance_right": round(100 - balance, 1) if balance is not None else None,
        "efficiency": efficiency,
        "cadence": _mean_channel(channels.get("cadence"), ignore_zero=True),
        "avg_watts": _mean_channel(channels.get("watts"), ignore_zero=True),
    }


async def get_pedaling(
    db: AsyncSession,
    user_id: int,
    *,
    activity_id: int | None = None,
    days: int = 180,
) -> dict[str, Any]:
    cutoff = date.today() - timedelta(days=days)
    stmt = (
        select(ActivityStream, ActivityRecord)
        .join(ActivityRecord, ActivityRecord.id == ActivityStream.activity_id)
        .where(
            ActivityRecord.user_id == user_id,
            ActivityRecord.date >= cutoff,
            ActivityStream.channels.has_key("left_pedal_smoothness"),
        )
        .order_by(ActivityRecord.date.desc())
    )
    rows = (await db.execute(stmt)).all()

    trend: list[dict[str, Any]] = []
    selected: tuple[ActivityStream, ActivityRecord] | None = None
    for stream, activity in rows:
        summary = _pedal_activity_summary(stream.channels or {})
        if summary is None:
            continue
        trend.append(
            {
                "activity_id": activity.id,
                "date": activity.date.isoformat(),
                "name": activity.name,
                **summary,
            }
        )
        if activity_id is not None and activity.id == activity_id:
            selected = (stream, activity)

    if selected is None and rows:
        selected = rows[0]

    detail: dict[str, Any] | None = None
    scatter: list[dict[str, Any]] = []
    if selected is not None:
        stream, activity = selected
        channels = stream.channels or {}
        times = _downsample(channels.get("time") or [], 320)
        length = len(times)
        left = _downsample(channels.get("left_pedal_smoothness") or [], 320)
        right = _downsample(channels.get("right_pedal_smoothness") or [], 320)
        left_torque = _downsample(channels.get("left_torque_effectiveness") or [], 320)
        right_torque = _downsample(channels.get("right_torque_effectiveness") or [], 320)
        balance = _downsample(channels.get("left_right_balance") or [], 320)
        cadence = _downsample(channels.get("cadence") or [], 320)

        series = []
        for index in range(length):
            series.append(
                {
                    "time": times[index] if index < len(times) else index,
                    "left_smoothness": _at(left, index),
                    "right_smoothness": _at(right, index),
                    "left_torque": _at(left_torque, index),
                    "right_torque": _at(right_torque, index),
                    "balance_left": _at(balance, index),
                    "cadence": _at(cadence, index),
                }
            )
        detail = {
            "activity_id": activity.id,
            "date": activity.date.isoformat(),
            "name": activity.name,
            "series": series,
            **_pedal_activity_summary(channels),
        }

        # Cadence vs smoothness scatter (sampled) for stroke-quality analysis.
        raw_cadence = channels.get("cadence") or []
        raw_smoothness = channels.get("left_pedal_smoothness") or []
        step = max(1, len(raw_smoothness) // 160) if raw_smoothness else 1
        for index in range(0, len(raw_smoothness), step):
            cad = _at(raw_cadence, index)
            smooth = _at(raw_smoothness, index)
            if cad and cad > 0 and smooth is not None:
                scatter.append({"cadence": cad, "smoothness": smooth})

    summary = {
        "smoothness": _mean([item["smoothness"] for item in trend if item["smoothness"] is not None]),
        "left_smoothness": _mean([item["left_smoothness"] for item in trend if item["left_smoothness"] is not None]),
        "right_smoothness": _mean([item["right_smoothness"] for item in trend if item["right_smoothness"] is not None]),
        "torque": _mean([item["torque"] for item in trend if item["torque"] is not None]),
        "left_torque": _mean([item["left_torque"] for item in trend if item["left_torque"] is not None]),
        "right_torque": _mean([item["right_torque"] for item in trend if item["right_torque"] is not None]),
        "balance_left": _mean([item["balance_left"] for item in trend if item["balance_left"] is not None]),
        "efficiency": _mean([item["efficiency"] for item in trend if item["efficiency"] is not None]),
        "sessions": len(trend),
    }

    return {"summary": summary, "trend": trend, "scatter": scatter, "detail": detail}


def _at(values: list[Any], index: int) -> Any:
    return values[index] if 0 <= index < len(values) else None


# ── Running dynamics ──────────────────────────────────────────────────────────


def _pick(raw: dict, *keys: str) -> float | None:
    for key in keys:
        value = _num(raw.get(key))
        if value is not None:
            return value
    return None


def _running_metrics(raw: dict | None) -> dict[str, float | None]:
    raw = raw or {}

    oscillation = _pick(raw, "average_vertical_oscillation", "avgVerticalOscillation")
    if oscillation is not None and oscillation < 30:
        oscillation *= 10  # Garmin stores cm

    stance_time = _pick(raw, "average_stance_time", "avgGroundContactTime", "avgStanceTime")
    vertical_ratio = _pick(raw, "average_vertical_ratio", "avgVerticalRatio")
    if vertical_ratio is not None and vertical_ratio < 1.5:
        vertical_ratio *= 100

    step_length = _pick(raw, "average_step_length", "avgStepLength")
    if step_length is not None:
        if step_length < 5:
            step_length *= 1000  # metres → mm
        elif step_length < 300:
            step_length *= 10  # cm → mm

    stride_length = _pick(raw, "avgStrideLength", "average_stride_length")
    if stride_length is not None and stride_length < 300:
        stride_length *= 10  # cm → mm

    cadence_cycles = _pick(raw, "average_cadence")
    cadence_spm = _pick(
        raw,
        "avgRunningCadenceInStepsPerMinute",
        "maxRunningCadenceInStepsPerMinute",
        "averageRunningCadenceInStepsPerMinute",
    )
    if cadence_spm is None and cadence_cycles is not None:
        cadence_spm = cadence_cycles * 2

    return {
        "vertical_oscillation_mm": round(oscillation, 1) if oscillation is not None else None,
        "ground_contact_time_ms": round(stance_time, 1) if stance_time is not None else None,
        "vertical_ratio_pct": round(vertical_ratio, 2) if vertical_ratio is not None else None,
        "step_length_mm": round(step_length, 1) if step_length is not None else None,
        "stride_length_mm": round(stride_length, 1) if stride_length is not None else None,
        "cadence_spm": round(cadence_spm, 1) if cadence_spm is not None else None,
        "avg_heart_rate": _pick(raw, "average_heartrate", "avgHeartRate"),
        "grade_adjusted_pace": _pick(raw, "averageGradeAdjustedPace", "grade_adjusted_pace"),
    }


def _stream_running_metrics(channels: dict) -> dict[str, float | None]:
    cadence = _mean_channel(channels.get("cadence"), ignore_zero=True)
    # Intervals stores running cadence as cycles/min (~79), Garmin as steps/min.
    if cadence is not None and cadence < 120:
        cadence = cadence * 2
    return {
        "vertical_oscillation_mm": _mean_channel(channels.get("vertical_oscillation")),
        "ground_contact_time_ms": _mean_channel(channels.get("stance_time")),
        "vertical_ratio_pct": _mean_channel(channels.get("vertical_ratio")),
        "step_length_mm": _mean_channel(channels.get("step_length")),
        "cadence_spm": round(cadence, 1) if cadence is not None else None,
    }


def _is_race(activity: ActivityRecord, raw: dict | None) -> bool:
    raw = raw or {}
    if raw.get("race") is True or raw.get("is_race") is True:
        return True
    text = f"{activity.name or ''}".lower()
    return any(token in text for token in ("race", "carrera", "maratón", "maraton", "media"))


async def get_running_dynamics(
    db: AsyncSession,
    user_id: int,
    *,
    activity_id: int | None = None,
    days: int = 365,
) -> dict[str, Any]:
    cutoff = date.today() - timedelta(days=days)
    activities = (
        await db.execute(
            select(ActivityRecord).where(ActivityRecord.user_id == user_id)
        )
    ).scalars().all()
    runs = [activity for activity in activities if _discipline(activity) == "running"]
    run_ids = [activity.id for activity in runs]

    streams = {
        stream.activity_id: stream
        for stream in (
            await db.execute(
                select(ActivityStream).where(ActivityStream.activity_id.in_(run_ids))
            )
        ).scalars().all()
    } if run_ids else {}

    rows: list[dict[str, Any]] = []
    for activity in runs:
        raw = activity.raw_data or {}
        metrics = _running_metrics(raw)
        stream = streams.get(activity.id)
        if stream and stream.channels:
            stream_metrics = _stream_running_metrics(stream.channels)
            for key, value in stream_metrics.items():
                if value is not None and metrics.get(key) is None:
                    metrics[key] = round(value, 1)
        if all(value is None for value in metrics.values()):
            continue
        rows.append(
            {
                "activity_id": activity.id,
                "date": activity.date.isoformat(),
                "name": activity.name,
                "activity_type": activity.activity_type,
                "distance_meters": _num(activity.distance_meters),
                "moving_time_seconds": activity.moving_time_seconds,
                "avg_pace_seconds_per_km": (
                    round(activity.moving_time_seconds / (float(activity.distance_meters) / 1000), 1)
                    if activity.moving_time_seconds and activity.distance_meters
                    else None
                ),
                "is_race": _is_race(activity, raw),
                "in_period": activity.date >= cutoff,
                **metrics,
            }
        )

    rows.sort(key=lambda item: item["date"], reverse=True)
    period_rows = [row for row in rows if row["in_period"]]

    def average(field: str, source: list[dict[str, Any]]) -> float | None:
        values = [row[field] for row in source if row.get(field) is not None]
        return _mean(values)

    summary = {
        "runs": len(rows),
        "runs_in_period": len(period_rows),
        "vertical_oscillation_mm": average("vertical_oscillation_mm", period_rows),
        "ground_contact_time_ms": average("ground_contact_time_ms", period_rows),
        "vertical_ratio_pct": average("vertical_ratio_pct", period_rows),
        "step_length_mm": average("step_length_mm", period_rows),
        "cadence_spm": average("cadence_spm", period_rows),
        "races": sum(1 for row in rows if row["is_race"]),
    }

    detail: dict[str, Any] | None = None
    target_id = activity_id
    if target_id is None and period_rows:
        target_id = period_rows[0]["activity_id"]
    if target_id is not None and target_id in streams:
        stream = streams[target_id]
        channels = stream.channels or {}
        activity = next((item for item in runs if item.id == target_id), None)
        vo = _downsample(channels.get("vertical_oscillation") or [], 300)
        gct = _downsample(channels.get("stance_time") or [], 300)
        ratio = _downsample(channels.get("vertical_ratio") or [], 300)
        step = _downsample(channels.get("step_length") or [], 300)
        cadence = _downsample(channels.get("cadence") or [], 300)
        times = _downsample(channels.get("time") or [], 300)
        size = max(len(vo), len(gct), len(ratio), len(step), len(cadence))
        series = [
            {
                "index": index,
                "time": _at(times, index),
                "vertical_oscillation": _at(vo, index),
                "ground_contact_time": _at(gct, index),
                "vertical_ratio": _at(ratio, index),
                "step_length": _at(step, index),
                "cadence": _at(cadence, index),
            }
            for index in range(size)
        ]
        detail = {
            "activity_id": target_id,
            "date": activity.date.isoformat() if activity else None,
            "name": activity.name if activity else None,
            "series": series,
            **_stream_running_metrics(channels),
        }

    races = [row for row in rows if row["is_race"]][:20]
    return {
        "summary": summary,
        "runs": rows[:120],
        "races": races,
        "detail": detail,
    }
