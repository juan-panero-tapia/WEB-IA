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

import logging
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


def _percentile(values: list[float], value: float | None) -> float | None:
    if value is None or not values:
        return None
    below = sum(1 for item in values if item <= value)
    return round(below / len(values) * 100, 1)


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

    admins = (
        await db.execute(
            select(User).where(User.role == UserRole.admin, User.is_active.is_(True))
        )
    ).scalars().all()
    recipients.update(user.email for user in admins if user.email)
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
    peers = (
        await db.execute(
            select(ActivityEvaluation, ActivityRecord)
            .join(ActivityRecord, ActivityRecord.id == ActivityEvaluation.activity_id)
            .where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.discipline == discipline,
            )
        )
    ).all()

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
        power_context.append(
            {
                "label": label,
                "key": key,
                "value": own,
                "best": max(clean) if clean else None,
                "median": round(median(clean), 1) if clean else None,
                "percentile": _percentile(clean, own),
                "delta": round(own - max(clean), 1) if own is not None and clean else None,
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
        "score": _num(evaluation.score) if evaluation else None,
        "percentile": _num(evaluation.percentile) if evaluation else None,
        "label": evaluation.label if evaluation else None,
        "rank": evaluation.rank if evaluation else None,
        "rank_of": evaluation.rank_of if evaluation else None,
        "records": evaluation.records_json if evaluation else [],
        "has_records": evaluation.has_records if evaluation else False,
        "power": power_context,
        "distance": distance_context,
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
