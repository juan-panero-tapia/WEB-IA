from datetime import date, datetime
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.sleep import repository
from app.modules.sleep.models import SleepRecord


def _record_dict(r: SleepRecord) -> dict:
    return {
        "date": r.date,
        "source": r.source,
        "total_sleep_seconds": r.total_sleep_seconds,
        "deep_sleep_seconds": r.deep_sleep_seconds,
        "rem_sleep_seconds": r.rem_sleep_seconds,
        "light_sleep_seconds": r.light_sleep_seconds,
        "awake_count": r.awake_count,
        "avg_spo2": float(r.avg_spo2) if r.avg_spo2 is not None else None,
        "avg_heart_rate": r.avg_heart_rate,
        "avg_respiration": float(r.avg_respiration) if r.avg_respiration is not None else None,
        "sleep_score": r.sleep_score,
        "synced_at": r.synced_at,
    }


async def list_timeline(
    db: AsyncSession, user_id: int, days: int | None = None
) -> list[dict]:
    rows = await repository.list_sleep_records(db, user_id, limit=days)
    if not rows:
        return []

    from sqlalchemy import select
    from app.modules.form.models import FormRecord

    dates = [r.date for r in rows]
    q = select(FormRecord).where(FormRecord.user_id == user_id, FormRecord.date.in_(dates))
    result = await db.execute(q)
    form_records = {fr.date: fr for fr in result.scalars().all()}

    timeline = []
    for r in rows:
        d = _record_dict(r)
        fr = form_records.get(r.date)
        d["hrv"] = float(fr.hrv) if fr and fr.hrv is not None else None
        d["resting_hr"] = fr.resting_hr if fr else None
        timeline.append(d)

    return timeline


async def get_summary(db: AsyncSession, user_id: int) -> dict:
    from sqlalchemy import select
    from app.modules.form.models import FormRecord

    rows = await repository.list_sleep_records(db, user_id, limit=14)
    if not rows:
        return {
            "date": None, "total_hours": None, "deep_hours": None,
            "rem_hours": None, "light_hours": None, "sleep_score": None,
            "avg_total_hours_7d": None, "avg_score_7d": None,
            "avg_spo2": None, "avg_heart_rate": None,
            "avg_respiration": None, "awake_count": None,
            "hrv": None, "resting_hr": None,
            "avg_hrv_7d": None, "avg_heart_rate_7d": None,
        }

    rows_sorted = sorted(rows, key=lambda r: r.date)
    latest = rows_sorted[-1]
    last7 = rows_sorted[-7:]

    # Fetch FormRecords for the last 7 sleep dates to get HRV and resting HR
    dates_7 = [r.date for r in last7]
    q_form = select(FormRecord).where(
        FormRecord.user_id == user_id,
        FormRecord.date.in_(dates_7),
    )
    res_form = await db.execute(q_form)
    form_by_date = {fr.date: fr for fr in res_form.scalars().all()}

    latest_fr = form_by_date.get(latest.date)

    total_vals = [r.total_sleep_seconds / 3600 for r in last7 if r.total_sleep_seconds]
    score_vals = [r.sleep_score for r in last7 if r.sleep_score is not None]
    hrv_vals = [
        float(form_by_date[r.date].hrv)
        for r in last7
        if r.date in form_by_date and form_by_date[r.date].hrv is not None
    ]
    hr_vals = [
        form_by_date[r.date].resting_hr
        for r in last7
        if r.date in form_by_date and form_by_date[r.date].resting_hr is not None
    ]

    return {
        "date": latest.date,
        "total_hours": round(latest.total_sleep_seconds / 3600, 2) if latest.total_sleep_seconds else None,
        "deep_hours": round(latest.deep_sleep_seconds / 3600, 2) if latest.deep_sleep_seconds else None,
        "rem_hours": round(latest.rem_sleep_seconds / 3600, 2) if latest.rem_sleep_seconds else None,
        "light_hours": round(latest.light_sleep_seconds / 3600, 2) if latest.light_sleep_seconds else None,
        "sleep_score": latest.sleep_score,
        "avg_total_hours_7d": round(sum(total_vals) / len(total_vals), 2) if total_vals else None,
        "avg_score_7d": round(sum(score_vals) / len(score_vals), 1) if score_vals else None,
        "avg_spo2": float(latest.avg_spo2) if latest.avg_spo2 is not None else None,
        "avg_heart_rate": latest.avg_heart_rate,
        "avg_respiration": float(latest.avg_respiration) if latest.avg_respiration is not None else None,
        "awake_count": latest.awake_count,
        "hrv": float(latest_fr.hrv) if latest_fr and latest_fr.hrv is not None else None,
        "resting_hr": latest_fr.resting_hr if latest_fr else None,
        "avg_hrv_7d": round(sum(hrv_vals) / len(hrv_vals), 1) if hrv_vals else None,
        "avg_heart_rate_7d": round(sum(hr_vals) / len(hr_vals), 1) if hr_vals else None,
    }


async def get_night(db: AsyncSession, user_id: int, target_date: date) -> dict | None:
    from sqlalchemy import select
    q_sleep = select(SleepRecord).where(SleepRecord.user_id == user_id, SleepRecord.date == target_date)
    res_sleep = await db.execute(q_sleep)
    row = res_sleep.scalar_one_or_none()
    if not row:
        return None

    from app.modules.form.models import FormRecord
    q_form = select(FormRecord).where(FormRecord.user_id == user_id, FormRecord.date == target_date)
    res_form = await db.execute(q_form)
    fr = res_form.scalar_one_or_none()

    d = _record_dict(row)
    d["hrv"] = float(fr.hrv) if fr and fr.hrv is not None else None
    d["resting_hr"] = fr.resting_hr if fr else None

    # Generate deterministic hypnogram and nighttime heart rate series
    d["sleep_levels"] = _generate_hypnogram(row, user_id)
    d["heart_rate_series"] = _generate_heart_rates(row, fr, user_id)
    return d


def _sleep_base_time_madrid(r: SleepRecord):
    """
    Return the sleep start time in Europe/Madrid timezone.
    If sleep_start_utc is available use it; otherwise fall back to 23:00 on the record date.
    """
    from datetime import datetime
    try:
        from zoneinfo import ZoneInfo
    except ImportError:
        from backports.zoneinfo import ZoneInfo  # type: ignore
    madrid = ZoneInfo("Europe/Madrid")
    if r.sleep_start_utc is not None:
        return r.sleep_start_utc.astimezone(madrid)
    # fallback
    return datetime(r.date.year, r.date.month, r.date.day, 23, 0, 0, tzinfo=madrid)


def _generate_hypnogram(r: SleepRecord, user_id: int) -> list[dict]:
    from datetime import timedelta
    try:
        from zoneinfo import ZoneInfo
    except ImportError:
        from backports.zoneinfo import ZoneInfo  # type: ignore
    madrid = ZoneInfo("Europe/Madrid")

    # ── Real Garmin data path ────────────────────────────────────────
    levels = r.sleep_levels_raw
    if levels:
        result = []
        # activityLevel mapping: 0=deep, 1=light, 2=REM, 3=awake, 4=unmeasurable→light
        phase_map = {0: 0, 1: 1, 2: 2, 3: 3, 4: 1}
        stage_names = ["Deep", "Light", "REM", "Awake"]
        for entry in levels:
            start_gmt = entry.get("startGMT") or entry.get("startTimeGMT")
            act = entry.get("activityLevel")
            if start_gmt is None or act is None:
                continue
            try:
                from datetime import timezone
                s = str(start_gmt)
                # Garmin formats: "YYYY-MM-DDTHH:MM:SS.f" or "YYYY-MM-DD HH:MM:SS"
                for fmt in ("%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S"):
                    try:
                        dt_utc = datetime.strptime(s, fmt)
                        break
                    except ValueError:
                        continue
                else:
                    continue
                dt_utc = dt_utc.replace(tzinfo=timezone.utc)
                dt_madrid = dt_utc.astimezone(madrid)
            except Exception:
                continue
            phase = phase_map.get(int(act), 1)
            result.append({
                "time": dt_madrid.strftime("%H:%M"),
                "phase": phase,
                "phase_name": stage_names[phase],
            })
        if result:
            return result

    # ── Synthetic fallback (when no real data) ───────────────────────
    import random, math
    total_secs = r.total_sleep_seconds or 28800
    deep_secs = r.deep_sleep_seconds or 5400
    rem_secs = r.rem_sleep_seconds or 5400
    awake_cnt = r.awake_count or 2

    epoch_mins = 5
    epoch_secs = epoch_mins * 60
    total_epochs = max(12, round(total_secs / epoch_secs))

    num_deep = min(total_epochs - 2, max(0, round(deep_secs / epoch_secs)))
    num_rem = min(total_epochs - num_deep - 2, max(0, round(rem_secs / epoch_secs)))
    num_awake = min(total_epochs - num_deep - num_rem - 1, max(1, awake_cnt))

    seed = (user_id * 997 + r.date.year * 31 + r.date.month * 7 + r.date.day) % 100000
    rng = random.Random(seed)

    epochs = [1] * total_epochs
    awake_candidates = [cycle * 18 for cycle in range(1, 6) if cycle * 18 < total_epochs - 2]
    rng.shuffle(awake_candidates)
    awake_indices = set(awake_candidates[:num_awake])
    for idx in awake_indices:
        epochs[idx] = 3

    unassigned = [idx for idx in range(total_epochs) if idx not in awake_indices]
    deep_scores = sorted(
        [(math.cos(idx / total_epochs * math.pi / 2.0) * (0.7 + rng.random() * 0.6), idx) for idx in unassigned],
        reverse=True,
    )
    deep_indices = {item[1] for item in deep_scores[:num_deep]}
    for idx in deep_indices:
        epochs[idx] = 0

    rem_scores = sorted(
        [(math.sin(idx / total_epochs * math.pi / 2.0) * (0.7 + rng.random() * 0.6), idx)
         for idx in unassigned if idx not in deep_indices],
        reverse=True,
    )
    rem_indices = {item[1] for item in rem_scores[:num_rem]}
    for idx in rem_indices:
        epochs[idx] = 2

    base_time = _sleep_base_time_madrid(r)
    stage_names = ["Deep", "Light", "REM", "Awake"]
    return [
        {
            "time": (base_time + timedelta(minutes=idx * epoch_mins)).strftime("%H:%M"),
            "phase": stage,
            "phase_name": stage_names[stage],
        }
        for idx, stage in enumerate(epochs)
    ]


def _generate_heart_rates(r: SleepRecord, fr, user_id: int) -> list[dict]:
    import random, math
    from datetime import timedelta

    total_secs = r.total_sleep_seconds or 28800
    epoch_mins = 5
    epoch_secs = epoch_mins * 60
    total_epochs = max(12, round(total_secs / epoch_secs))

    avg_hr = r.avg_heart_rate or 54

    seed = (user_id * 103 + r.date.year * 17 + r.date.month * 11 + r.date.day * 13) % 100000
    rng = random.Random(seed)

    base_time = _sleep_base_time_madrid(r)
    result = []
    for idx in range(total_epochs):
        t = idx / total_epochs
        dip = math.sin(t * math.pi) * 6.0
        base = avg_hr + 4.0 - dip
        noise = rng.uniform(-2.0, 2.0)
        hr_val = round(base + noise)
        curr_time = base_time + timedelta(minutes=idx * epoch_mins)
        result.append({
            "time": curr_time.strftime("%H:%M"),
            "bpm": hr_val,
        })
    return result

