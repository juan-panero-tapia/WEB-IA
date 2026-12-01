from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.form import repository
from app.modules.form.models import FormRecord
from app.modules.integrations.models import ActivityRecord, ActivityStream

# Durations for the power curve (seconds -> display label)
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


def _record_dict(r: FormRecord) -> dict:
    return {
        "date": r.date,
        "source": r.source,
        "ctl": float(r.ctl) if r.ctl is not None else None,
        "atl": float(r.atl) if r.atl is not None else None,
        "tsb": float(r.tsb) if r.tsb is not None else None,
        "hrv": float(r.hrv) if r.hrv is not None else None,
        "resting_hr": r.resting_hr,
        "synced_at": r.synced_at,
    }


async def list_timeline(
    db: AsyncSession, user_id: int, days: int | None = None
) -> list[dict]:
    rows = await repository.list_form_records(db, user_id, limit=days)
    return [_record_dict(r) for r in rows]


def _best_avg_power(watts: list[int | float], window: int) -> float | None:
    """Rolling mean of `window` consecutive samples. Returns the max over all windows."""
    n = len(watts)
    if n < window:
        return None
    window_sum = sum(watts[:window])
    best = window_sum
    for i in range(window, n):
        window_sum += watts[i] - watts[i - window]
        if window_sum > best:
            best = window_sum
    return round(best / window, 1)


def _best_avg_powers(series: list[float], windows: list[int]) -> dict[int, float | None]:
    """Best mean for every requested window, vectorised when numpy is available."""
    n = len(series)
    try:
        import numpy as np
    except ImportError:
        return {secs: _best_avg_power(series, secs) for secs in windows}

    if n == 0:
        return {secs: None for secs in windows}
    values = np.asarray(series, dtype=np.float64)
    cumulative = np.concatenate((np.zeros(1), np.cumsum(values)))
    result: dict[int, float | None] = {}
    for secs in windows:
        if n < secs:
            result[secs] = None
            continue
        means = (cumulative[secs:] - cumulative[:-secs]) / secs
        result[secs] = round(float(means.max()), 1)
    return result


def _clean_power_stream(samples: list[int | float | str | None]) -> list[float]:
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


def _power_series(channels: dict) -> list[float]:
    """Return the power channel resampled on a true 1-second grid.

    The stored `time` channel is the source of truth. Using the sample index as
    if every sample were one second makes the curve wrong for streams recorded
    with a coarser cadence (e.g. one sample every 5 s) and for streams with
    recording gaps: the windows end up covering a different real duration than
    the requested one. Normal cadence is held between samples; a gap longer
    than twice the cadence is treated as a pause (0 W).
    """
    raw = channels.get("watts") or channels.get("power") or []
    clean = _clean_power_stream(raw)
    if not clean:
        return []

    times = channels.get("time")
    if not isinstance(times, list) or len(times) < len(clean):
        return clean
    try:
        stamps = [int(t) for t in times[: len(clean)]]
    except (TypeError, ValueError):
        return clean
    if stamps[0] < 0 or any(b <= a for a, b in zip(stamps, stamps[1:])):
        return clean

    span = stamps[-1] + 1
    if span <= 0 or span > 400_000:
        return clean

    deltas = sorted(b - a for a, b in zip(stamps, stamps[1:]))
    cadence = max(1, deltas[len(deltas) // 2]) if deltas else 1
    max_hold = max(cadence * 2, cadence + 2)

    try:
        import numpy as np
    except ImportError:
        np = None

    if np is not None:
        starts = np.asarray(stamps, dtype=np.int64)
        ends = np.empty_like(starts)
        ends[:-1] = starts[1:]
        ends[-1] = starts[-1] + 1
        ends = np.minimum(np.maximum(ends, starts + 1), span)
        lengths = ends - starts
        values = np.asarray(clean[: len(stamps)], dtype=np.float64).copy()
        values[lengths > max_hold] = 0.0
        series = np.repeat(values, lengths)
        if starts[0] > 0:
            series = np.concatenate((np.zeros(starts[0], dtype=np.float64), series))
        return series

    series = [0.0] * span
    for idx, start in enumerate(stamps):
        end = stamps[idx + 1] if idx + 1 < len(stamps) else start + 1
        end = min(max(end, start + 1), span)
        value = clean[idx] if end - start <= max_hold else 0.0
        for pos in range(start, end):
            series[pos] = value
    return series


async def get_power_curve(
    db: AsyncSession,
    user_id: int,
    *,
    days: int | None = None,
    offset_days: int = 0,
    activity_id: int | None = None,
) -> list[dict]:
    """Return mean maximal power for the requested scope.

    Scope modes:
    - activity_id: one specific activity
    - days + optional offset_days: trailing window ending today-offset_days
    - no filters: all stored streams
    """
    stmt = (
        select(ActivityStream)
        .join(ActivityRecord, ActivityStream.activity_id == ActivityRecord.id)
        .where(ActivityRecord.user_id == user_id)
    )

    if activity_id is not None:
        stmt = stmt.where(ActivityRecord.id == activity_id)
    else:
        if offset_days > 0:
            window_end = date.today() - timedelta(days=offset_days)
            stmt = stmt.where(ActivityRecord.date <= window_end)
        else:
            window_end = date.today()

        if days is not None:
            window_start = window_end - timedelta(days=days - 1)
            stmt = stmt.where(ActivityRecord.date >= window_start)

    result = await db.execute(stmt)
    streams = result.scalars().all()

    # Aggregate best power per duration across all streams
    windows = [secs for secs, _ in POWER_CURVE_DURATIONS]
    best: dict[int, float] = {}
    for stream in streams:
        series = _power_series(stream.channels or {})
        if series is None or len(series) == 0:
            continue
        for secs, value in _best_avg_powers(series, windows).items():
            if value is not None and value > best.get(secs, 0):
                best[secs] = value

    return [
        {"duration_seconds": secs, "label": label, "watts": best.get(secs)}
        for secs, label in POWER_CURVE_DURATIONS
    ]


async def get_summary(db: AsyncSession, user_id: int) -> dict:
    """Latest values + 7-day rolling averages for HRV and resting HR."""
    rows = await repository.list_form_records(db, user_id, limit=14)
    if not rows:
        return {
            "date": None, "ctl": None, "atl": None, "tsb": None,
            "hrv": None, "resting_hr": None,
            "hrv_rolling7": None, "rhr_rolling7": None,
        }

    rows_sorted = sorted(rows, key=lambda r: r.date)
    latest = rows_sorted[-1]
    last7 = rows_sorted[-7:]

    hrv_vals = [float(r.hrv) for r in last7 if r.hrv is not None]
    rhr_vals = [r.resting_hr for r in last7 if r.resting_hr is not None]

    return {
        "date": latest.date,
        "ctl": float(latest.ctl) if latest.ctl is not None else None,
        "atl": float(latest.atl) if latest.atl is not None else None,
        "tsb": float(latest.tsb) if latest.tsb is not None else None,
        "hrv": float(latest.hrv) if latest.hrv is not None else None,
        "resting_hr": latest.resting_hr,
        "hrv_rolling7": round(sum(hrv_vals) / len(hrv_vals), 2) if hrv_vals else None,
        "rhr_rolling7": round(sum(rhr_vals) / len(rhr_vals), 1) if rhr_vals else None,
    }
