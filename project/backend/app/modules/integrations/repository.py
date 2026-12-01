import json
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import cast, delete, func, select, text
from sqlalchemy.dialects.postgresql import JSONB, insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.modules.form.models import FormRecord
from app.modules.integrations.models import (
    ActivityRecord,
    ActivityStream,
    GarminWorkout,
    IntegrationCredential,
    SyncJob,
    UserSyncConfig,
)
from app.modules.sleep.models import SleepRecord

UTC = timezone.utc

_SOURCE_PRIORITY = {
    "intervals_icu": 30,
    "garmin": 20,
    "garmin_file": 10,
}

_DEDUP_SUPPORTED_SOURCES = {"intervals_icu", "garmin", "garmin_file"}

# Tolerance for activity deduplication matching
_DEDUP_TIME_TOLERANCE_S = 60   # ± 60 seconds on moving time
_DEDUP_DIST_TOLERANCE_M = 200  # ± 200 metres on distance


# ── Credentials ────────────────────────────────────────────────────────────────

async def get_credential(
    db: AsyncSession, user_id: int, service: str
) -> IntegrationCredential | None:
    result = await db.execute(
        select(IntegrationCredential).where(
            IntegrationCredential.user_id == user_id,
            IntegrationCredential.service == service,
        )
    )
    return result.scalar_one_or_none()


async def list_credentials(
    db: AsyncSession, user_id: int
) -> list[IntegrationCredential]:
    result = await db.execute(
        select(IntegrationCredential).where(IntegrationCredential.user_id == user_id)
    )
    return list(result.scalars().all())


async def save_credential(
    db: AsyncSession,
    user_id: int,
    service: str,
    encrypted_data: str,
    *,
    is_configured: bool = True,
) -> IntegrationCredential:
    cred = await get_credential(db, user_id, service)
    if cred:
        cred.encrypted_data = encrypted_data
        cred.is_configured = is_configured
        cred.verification_status = "unchecked"
        cred.verification_message = None
        cred.last_verified_at = None
    else:
        cred = IntegrationCredential(
            user_id=user_id,
            service=service,
            encrypted_data=encrypted_data,
            is_configured=is_configured,
        )
        db.add(cred)
    await db.commit()
    await db.refresh(cred)
    return cred


async def update_credential_verification(
    db: AsyncSession,
    user_id: int,
    service: str,
    *,
    status: str,
    message: str | None = None,
    encrypted_data: str | None = None,
) -> IntegrationCredential | None:
    cred = await get_credential(db, user_id, service)
    if not cred:
        return None
    cred.verification_status = status
    cred.verification_message = message
    cred.last_verified_at = datetime.now(UTC)
    if encrypted_data is not None:
        cred.encrypted_data = encrypted_data
    await db.commit()
    await db.refresh(cred)
    return cred


async def delete_credential(db: AsyncSession, user_id: int, service: str) -> bool:
    cred = await get_credential(db, user_id, service)
    if not cred:
        return False
    await db.delete(cred)
    await db.commit()
    return True


# ── Sync config ────────────────────────────────────────────────────────────────

async def get_or_create_sync_config(
    db: AsyncSession, user_id: int
) -> UserSyncConfig:
    result = await db.execute(
        select(UserSyncConfig).where(UserSyncConfig.user_id == user_id)
    )
    config = result.scalar_one_or_none()
    if not config:
        config = UserSyncConfig(user_id=user_id)
        db.add(config)
        await db.commit()
        await db.refresh(config)
    return config


async def update_sync_config(
    db: AsyncSession, user_id: int, data: dict[str, Any]
) -> UserSyncConfig:
    config = await get_or_create_sync_config(db, user_id)
    for key, value in data.items():
        setattr(config, key, value)
    await db.commit()
    await db.refresh(config)
    return config


# ── Sync jobs ──────────────────────────────────────────────────────────────────

async def create_sync_job(
    db: AsyncSession,
    user_id: int,
    triggered_by: int,
    service: str | None,
) -> SyncJob:
    job = SyncJob(user_id=user_id, triggered_by=triggered_by, service=service)
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return job


async def get_sync_job(db: AsyncSession, job_id: int) -> SyncJob | None:
    return await db.get(SyncJob, job_id)


async def list_sync_jobs(
    db: AsyncSession, user_id: int, limit: int = 20
) -> list[SyncJob]:
    result = await db.execute(
        select(SyncJob)
        .where(SyncJob.user_id == user_id)
        .order_by(SyncJob.created_at.desc())
        .limit(limit)
    )
    return list(result.scalars().all())


async def count_recent_jobs(
    db: AsyncSession, user_id: int, hours: int = 1
) -> int:
    from datetime import timedelta
    since = datetime.now(UTC) - timedelta(hours=hours)
    result = await db.execute(
        select(func.count(SyncJob.id)).where(
            SyncJob.user_id == user_id,
            SyncJob.created_at >= since,
        )
    )
    return result.scalar_one() or 0


async def update_job_status(
    db: AsyncSession,
    job_id: int,
    status: str,
    *,
    records_synced: int = 0,
    error_message: str | None = None,
) -> None:
    job = await db.get(SyncJob, job_id)
    if not job:
        return
    # Never overwrite a terminal state — protects cancelled/failed jobs from
    # being revived by a Celery task that finished after cancellation.
    if job.status in ("completed", "failed", "cancelled"):
        return
    job.status = status
    if status == "running":
        job.started_at = datetime.now(UTC)
    elif status in ("completed", "failed"):
        job.completed_at = datetime.now(UTC)
        job.records_synced = records_synced
        job.error_message = error_message
    await db.commit()


async def cancel_sync_job(
    db: AsyncSession,
    job_id: int,
    user_id: int,
) -> SyncJob | None:
    """Mark a pending/running job as cancelled. Returns None if not found or already terminal."""
    job = await db.get(SyncJob, job_id)
    if not job or job.user_id != user_id:
        return None
    if job.status in ("completed", "failed", "cancelled"):
        return job
    job.status = "cancelled"
    job.completed_at = datetime.now(UTC)
    job.error_message = "Cancelled by user"
    await db.commit()
    await db.refresh(job)
    return job


async def expire_stale_jobs(
    db: AsyncSession,
    user_id: int,
    timeout_minutes: int = 10,
) -> int:
    """Mark pending/running jobs older than timeout as failed. Returns count of expired jobs."""
    from datetime import timedelta
    from sqlalchemy import update as sa_update
    cutoff = datetime.now(UTC) - timedelta(minutes=timeout_minutes)
    result = await db.execute(
        sa_update(SyncJob)
        .where(
            SyncJob.user_id == user_id,
            SyncJob.status.in_(["pending", "running"]),
            SyncJob.created_at < cutoff,
        )
        .values(
            status="failed",
            completed_at=datetime.now(UTC),
            error_message=f"Timed out after {timeout_minutes} minutes — no response from worker",
        )
        .execution_options(synchronize_session="fetch")
    )
    await db.commit()
    return result.rowcount


# ── Activity records ───────────────────────────────────────────────────────────

async def upsert_activity(
    db: AsyncSession, user_id: int, source: str, row: dict[str, Any]
) -> ActivityRecord:
    """
    Insert or update an activity record.

    Before doing the standard upsert on (user_id, source, external_id) we check
    source_external_ids: if this source+external_id pair already lives inside a
    merged (deduplicated) row, we update that row instead of creating a new one.
    This is the "memory" that prevents re-duplicating after a dedup merge.
    """
    external_id = str(row["external_id"])

    # Check if already merged into an existing row under this source
    existing = await db.execute(
        select(ActivityRecord).where(
            ActivityRecord.user_id == user_id,
            ActivityRecord.source_external_ids.op("@>")(
                cast(json.dumps({source: external_id}), JSONB)
            ),
        )
    )
    candidates = list(existing.scalars().all())

    # Pick the best match: prefer merged rows (sources length > 1); if tie, pick lowest id
    merged_row: ActivityRecord | None = None
    if candidates:
        merged_row = max(candidates, key=lambda r: (len(r.sources), -r.id))

    if merged_row is not None:
        # Update the merged row with fresh data (don't overwrite richer source's fields)
        for col in (
            "name", "activity_type", "moving_time_seconds", "distance_meters",
            "avg_power_watts", "normalized_power_watts", "avg_heart_rate",
            "training_load", "intensity_factor", "efficiency_factor",
            "kilojoules", "raw_data",
        ):
            new_val = row.get(col)
            if new_val is not None:
                # Only overwrite with non-null values from this source
                current = getattr(merged_row, col)
                if current is None:
                    setattr(merged_row, col, new_val)
        if source not in (merged_row.sources or []):
            merged_row.sources = [*(merged_row.sources or []), source]
            flag_modified(merged_row, "sources")
        source_external_ids = dict(merged_row.source_external_ids or {})
        if source_external_ids.get(source) != external_id:
            source_external_ids[source] = external_id
            merged_row.source_external_ids = source_external_ids
            flag_modified(merged_row, "source_external_ids")
        merged_row.synced_at = datetime.now(UTC)
        return merged_row

    # Standard upsert — new activity from this source
    sources_val = [source]
    source_eids_val = {source: external_id}

    stmt = pg_insert(ActivityRecord).values(
        user_id=user_id,
        source=source,
        external_id=external_id,
        sources=sources_val,
        source_external_ids=source_eids_val,
        **{k: v for k, v in row.items() if k != "external_id"},
    )
    update_cols = {
        c: stmt.excluded[c]
        for c in (
            "date", "name", "activity_type", "moving_time_seconds", "distance_meters",
            "avg_power_watts", "normalized_power_watts", "avg_heart_rate",
            "training_load", "intensity_factor", "efficiency_factor",
            "kilojoules", "raw_data", "synced_at",
        )
    }
    stmt = stmt.on_conflict_do_update(
        index_elements=["user_id", "source", "external_id"],
        set_=update_cols,
    )
    stmt = stmt.returning(ActivityRecord)
    result = await db.execute(stmt)
    return result.scalar_one()


async def get_activity_by_source_external_id(
    db: AsyncSession,
    user_id: int,
    source: str,
    external_id: str,
) -> ActivityRecord | None:
    result = await db.execute(
        select(ActivityRecord).where(
            ActivityRecord.user_id == user_id,
            ActivityRecord.source_external_ids.op("@>")(
                cast(json.dumps({source: str(external_id)}), JSONB)
            ),
        )
    )
    return result.scalar_one_or_none()


async def get_activity_by_id(
    db: AsyncSession, user_id: int, activity_id: int
) -> ActivityRecord | None:
    result = await db.execute(
        select(ActivityRecord).where(
            ActivityRecord.id == activity_id, ActivityRecord.user_id == user_id
        )
    )
    return result.scalar_one_or_none()


async def delete_activity(db: AsyncSession, user_id: int, activity_id: int) -> bool:
    """Delete an activity record belonging to the given user. Returns True if deleted."""
    result = await db.execute(
        select(ActivityRecord).where(
            ActivityRecord.id == activity_id,
            ActivityRecord.user_id == user_id,
        )
    )
    row = result.scalar_one_or_none()
    if row is None:
        return False
    await db.delete(row)
    await db.commit()
    return True


async def list_activities(
    db: AsyncSession,
    user_id: int,
    page: int = 1,
    per_page: int = 20,
    source: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[list[ActivityRecord], int]:
    q = select(ActivityRecord).where(ActivityRecord.user_id == user_id)
    if source:
        q = q.where(ActivityRecord.sources.op("@>")(json.dumps([source])))
    if start_date:
        q = q.where(ActivityRecord.date >= start_date)
    if end_date:
        q = q.where(ActivityRecord.date <= end_date)
    total = await db.scalar(select(func.count()).select_from(q.subquery()))
    rows = (
        await db.execute(
            q.order_by(ActivityRecord.date.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    ).scalars().all()
    return list(rows), total or 0


async def get_weekly_training_summary(
    db: AsyncSession,
    user_id: int,
    weeks: int = 16,
    days: int | None = None,
) -> list[dict]:
    """Return per-ISO-week aggregated training load, volume and time for the last N weeks.

    Also includes per-sport-category TSS breakdown (cycling, running, strength, swimming, other).
    """
    filter_clause = "date >= CURRENT_DATE - (:days * INTERVAL '1 day')" if days is not None else "date >= CURRENT_DATE - (:weeks * INTERVAL '1 week')"
    stmt = text(f"""
        SELECT
            DATE_TRUNC('week', date)::date        AS week_start,
            COALESCE(SUM(training_load), 0)       AS total_tss,
            COALESCE(SUM(distance_meters), 0)     AS total_distance_m,
            COALESCE(SUM(moving_time_seconds), 0) AS total_seconds,
            COUNT(*)                               AS activity_count,
            -- Per-category TSS breakdown
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'cycling','ride','road_biking','gravel_cycling','mountain_biking',
                'indoor_cycling','virtual_ride','bike','cycling_generic'
            ) THEN training_load ELSE 0 END), 0) AS tss_cycling,
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'running','trail_running','treadmill_running','track_running'
            ) THEN training_load ELSE 0 END), 0) AS tss_running,
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'strength_training','fitness_equipment','yoga','pilates','elliptical','cardio'
            ) THEN training_load ELSE 0 END), 0) AS tss_strength,
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'swimming','open_water_swimming','pool_swimming'
            ) THEN training_load ELSE 0 END), 0) AS tss_swimming,
            COALESCE(SUM(CASE WHEN LOWER(COALESCE(activity_type,'')) NOT IN (
                'cycling','ride','road_biking','gravel_cycling','mountain_biking',
                'indoor_cycling','virtual_ride','bike','cycling_generic',
                'running','trail_running','treadmill_running','track_running',
                'strength_training','fitness_equipment','yoga','pilates','elliptical','cardio',
                'swimming','open_water_swimming','pool_swimming'
            ) THEN training_load ELSE 0 END), 0) AS tss_other,
            -- Per-category seconds breakdown
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'cycling','ride','road_biking','gravel_cycling','mountain_biking',
                'indoor_cycling','virtual_ride','bike','cycling_generic'
            ) THEN moving_time_seconds ELSE 0 END), 0) AS seconds_cycling,
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'running','trail_running','treadmill_running','track_running'
            ) THEN moving_time_seconds ELSE 0 END), 0) AS seconds_running,
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'strength_training','fitness_equipment','yoga','pilates','elliptical','cardio'
            ) THEN moving_time_seconds ELSE 0 END), 0) AS seconds_strength,
            COALESCE(SUM(CASE WHEN LOWER(activity_type) IN (
                'swimming','open_water_swimming','pool_swimming'
            ) THEN moving_time_seconds ELSE 0 END), 0) AS seconds_swimming,
            COALESCE(SUM(CASE WHEN LOWER(COALESCE(activity_type,'')) NOT IN (
                'cycling','ride','road_biking','gravel_cycling','mountain_biking',
                'indoor_cycling','virtual_ride','bike','cycling_generic',
                'running','trail_running','treadmill_running','track_running',
                'strength_training','fitness_equipment','yoga','pilates','elliptical','cardio',
                'swimming','open_water_swimming','pool_swimming'
            ) THEN moving_time_seconds ELSE 0 END), 0) AS seconds_other
        FROM activity_records
        WHERE user_id    = :user_id
          AND {filter_clause}
        GROUP BY DATE_TRUNC('week', date)
        ORDER BY week_start ASC
    """)
    params = {"user_id": user_id, "weeks": weeks}
    if days is not None:
        params["days"] = days
    result = await db.execute(stmt, params)
    rows = result.mappings().all()
    return [dict(r) for r in rows]


# ── Activity deduplication ─────────────────────────────────────────────────────

def _parse_time(raw: dict, keys: list[str]) -> datetime | None:
    for k in keys:
        val = raw.get(k)
        if val:
            try:
                cleaned = str(val).replace(" ", "T")
                if ".0" in cleaned and not cleaned.endswith("Z"):
                    cleaned = cleaned.split(".0")[0]
                return datetime.fromisoformat(cleaned)
            except ValueError:
                pass
    return None


def _to_utc_naive(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _activity_time_keys(record: ActivityRecord) -> tuple[list[str], list[str]]:
    sources = set(record.sources or [record.source])
    if "intervals_icu" in sources:
        return ["start_date", "startDate"], ["start_date_local", "startDateLocal"]
    return ["startTimeGMT", "activity_start"], ["startTimeLocal"]


def _dedup_match_score(a: ActivityRecord, b: ActivityRecord) -> int | None:
    a_sources = set(a.sources or [a.source])
    b_sources = set(b.sources or [b.source])
    if a_sources & b_sources:
        return None
    if not ((a_sources | b_sources) & _DEDUP_SUPPORTED_SOURCES):
        return None

    day_diff = abs((a.date - b.date).days)
    if day_diff > 1:
        return None

    a_raw = a.raw_data or {}
    b_raw = b.raw_data or {}
    a_gmt_keys, a_local_keys = _activity_time_keys(a)
    b_gmt_keys, b_local_keys = _activity_time_keys(b)

    a_gmt = _parse_time(a_raw, a_gmt_keys)
    b_gmt = _parse_time(b_raw, b_gmt_keys)

    time_diff_s = None
    if a_gmt and b_gmt:
        time_diff_s = abs((_to_utc_naive(a_gmt) - _to_utc_naive(b_gmt)).total_seconds())

    if time_diff_s is None:
        a_local = _parse_time(a_raw, a_local_keys)
        b_local = _parse_time(b_raw, b_local_keys)
        if a_local and b_local:
            time_diff_s = abs((_to_utc_naive(a_local) - _to_utc_naive(b_local)).total_seconds())

    dur_diff_s = None
    if a.moving_time_seconds is not None and b.moving_time_seconds is not None:
        dur_diff_s = abs(a.moving_time_seconds - b.moving_time_seconds)

    dist_diff_m = None
    if a.distance_meters is not None and b.distance_meters is not None:
        dist_diff_m = abs(float(a.distance_meters) - float(b.distance_meters))

    is_match = False
    score = 0

    if time_diff_s is not None and time_diff_s <= 900:
        is_match = True
        score += int(1000 - time_diff_s)

    if not is_match:
        time_ok = dur_diff_s is not None and dur_diff_s <= 120
        dist_ok = dist_diff_m is not None and dist_diff_m <= 300

        if a.moving_time_seconds is not None and b.moving_time_seconds is not None:
            if a.distance_meters is not None and b.distance_meters is not None:
                if float(a.distance_meters) < 100 or float(b.distance_meters) < 100:
                    is_match = time_ok
                else:
                    is_match = time_ok and dist_ok
            else:
                is_match = time_ok
        elif a.distance_meters is not None and b.distance_meters is not None:
            is_match = dist_ok

    if not is_match:
        return None

    if dur_diff_s is not None:
        score += int(600 - min(dur_diff_s, 600))
    if dist_diff_m is not None:
        score += int(500 - min(dist_diff_m, 500))

    for source in a_sources | b_sources:
        score += _SOURCE_PRIORITY.get(source, 0)
    return score


def _preferred_primary(
    left: ActivityRecord,
    right: ActivityRecord,
) -> tuple[ActivityRecord, ActivityRecord]:
    left_priority = _SOURCE_PRIORITY.get(left.source, 0)
    right_priority = _SOURCE_PRIORITY.get(right.source, 0)
    if right_priority > left_priority:
        return right, left
    if left_priority > right_priority:
        return left, right
    if left.id <= right.id:
        return left, right
    return right, left


def _channel_non_null_count(values: Any) -> int:
    if not isinstance(values, list):
        return 0
    count = 0
    for value in values:
        if value is None:
            continue
        if isinstance(value, (int, float)) and value == 0:
            count += 1
            continue
        if value:
            count += 1
    return count


def _stream_payload_score(channels: dict | None) -> int:
    if not isinstance(channels, dict):
        return 0
    score = 0
    channel_weights = {
        "time": 2,
        "watts": 6,
        "heartrate": 4,
        "cadence": 3,
        "distance": 4,
        "altitude": 2,
        "velocity_smooth": 2,
        "latitude": 2,
        "longitude": 2,
        "temperature": 1,
    }
    for key, values in channels.items():
        non_null = _channel_non_null_count(values)
        if non_null == 0:
            continue
        score += non_null * channel_weights.get(key, 1)
    return score


def _choose_channel_values(existing: Any, incoming: Any) -> Any:
    if not isinstance(existing, list):
        return incoming
    if not isinstance(incoming, list):
        return existing

    existing_score = (_channel_non_null_count(existing), len(existing))
    incoming_score = (_channel_non_null_count(incoming), len(incoming))
    if incoming_score > existing_score:
        return incoming
    return existing


def _merge_stream_channels(existing: dict | None, incoming: dict | None) -> dict:
    existing = existing or {}
    incoming = incoming or {}
    merged: dict[str, Any] = {}
    for key in sorted(set(existing) | set(incoming)):
        if key in existing and key in incoming:
            merged[key] = _choose_channel_values(existing[key], incoming[key])
        elif key in incoming:
            merged[key] = incoming[key]
        else:
            merged[key] = existing[key]
    return merged


async def find_dedup_candidates(
    db: AsyncSession, user_id: int
) -> list[tuple[ActivityRecord, ActivityRecord]]:
    """
    Find pairs of activities (intervals_icu + garmin) that look like the same workout.
    Matches across timezone boundaries (±1 day dates), start times, moving time,
    and distance.
    """
    result = await db.execute(
        select(ActivityRecord).where(ActivityRecord.user_id == user_id)
    )
    candidates = [
        row
        for row in result.scalars().all()
        if set(row.sources or [row.source]) & _DEDUP_SUPPORTED_SOURCES
    ]

    scored_pairs: list[tuple[int, ActivityRecord, ActivityRecord]] = []
    for idx, left in enumerate(candidates):
        for right in candidates[idx + 1 :]:
            score = _dedup_match_score(left, right)
            if score is None:
                continue
            primary, secondary = _preferred_primary(left, right)
            scored_pairs.append((score, primary, secondary))

    scored_pairs.sort(key=lambda item: (item[0], -item[1].id, -item[2].id), reverse=True)

    used_ids: set[int] = set()
    selected: list[tuple[ActivityRecord, ActivityRecord]] = []
    for _, primary, secondary in scored_pairs:
        if primary.id in used_ids or secondary.id in used_ids:
            continue
        selected.append((primary, secondary))
        used_ids.add(primary.id)
        used_ids.add(secondary.id)

    return selected


async def merge_activities(
    db: AsyncSession,
    primary: ActivityRecord,
    secondary: ActivityRecord,
) -> ActivityRecord:
    """
    Merge secondary into primary:
      1. Enrich primary with non-null fields from secondary (without overwriting).
      2. Update primary.sources and primary.source_external_ids to record both origins.
      3. Delete the secondary row.

    After this, future syncs that produce secondary's (source, external_id) will find
    the external_id inside primary.source_external_ids and update primary instead of
    creating a new row.
    """
    # Enrich primary with any non-null fields secondary has that primary lacks
    for col in (
        "name", "activity_type", "moving_time_seconds", "distance_meters",
        "avg_power_watts", "normalized_power_watts", "avg_heart_rate",
        "training_load", "intensity_factor", "efficiency_factor", "kilojoules",
    ):
        if getattr(primary, col) is None and getattr(secondary, col) is not None:
            setattr(primary, col, getattr(secondary, col))

    if isinstance(primary.raw_data, dict) and isinstance(secondary.raw_data, dict):
        primary.raw_data = {**secondary.raw_data, **primary.raw_data}
        flag_modified(primary, "raw_data")
    elif primary.raw_data is None and secondary.raw_data is not None:
        primary.raw_data = secondary.raw_data
        flag_modified(primary, "raw_data")

    # Merge provenance — build new lists from both records
    merged_sources = list(dict.fromkeys([*(primary.sources or []), *(secondary.sources or [])]))
    merged_eids = {**primary.source_external_ids, **secondary.source_external_ids}

    primary.sources = merged_sources
    primary.source_external_ids = merged_eids
    flag_modified(primary, "sources")
    flag_modified(primary, "source_external_ids")
    primary.synced_at = datetime.now(UTC)

    primary_stream = await get_activity_stream(db, primary.id)
    secondary_stream = await get_activity_stream(db, secondary.id)

    if primary_stream is None and secondary_stream is not None:
        secondary_stream.activity_id = primary.id
        secondary_stream.fetched_at = datetime.now(UTC)
    elif primary_stream is not None and secondary_stream is not None:
        primary_score = _stream_payload_score(primary_stream.channels)
        secondary_score = _stream_payload_score(secondary_stream.channels)
        primary_stream.channels = _merge_stream_channels(primary_stream.channels, secondary_stream.channels)
        flag_modified(primary_stream, "channels")
        primary_stream.sample_count = max(
            (len(v) for v in primary_stream.channels.values() if isinstance(v, list)),
            default=0,
        )
        primary_stream.fetched_at = datetime.now(UTC)
        if secondary_score > primary_score:
            primary_stream.external_id = secondary_stream.external_id
        await db.delete(secondary_stream)

    # Remove secondary — future syncs will find its external_id in primary.source_external_ids
    await db.delete(secondary)
    await db.flush()
    return primary


async def run_dedup_for_user(db: AsyncSession, user_id: int) -> int:
    """Find and merge all duplicate activity pairs for a user. Returns merge count."""
    merged = 0
    while True:
        candidates = await find_dedup_candidates(db, user_id)
        if not candidates:
            break
        pass_merged = 0
        for primary, secondary in candidates:
            await merge_activities(db, primary, secondary)
            merged += 1
            pass_merged += 1
        if pass_merged == 0:
            break

    # Clean up orphan rows: single-source rows whose external_id already exists
    # inside a merged row's source_external_ids. This happens when a previous dedup
    # correctly merged the pair but flag_modified was missing, so source_external_ids
    # on the merged row was never persisted — subsequent syncs re-created the orphan.
    orphans_deleted = await _delete_orphan_duplicates(db, user_id)
    merged += orphans_deleted

    if merged:
        await db.commit()
    return merged


async def _delete_orphan_duplicates(db: AsyncSession, user_id: int) -> int:
    """
    Delete single-source rows that are redundant because their (source, external_id)
    pair already appears inside a merged row's source_external_ids JSONB.
    Returns the count of deleted rows.
    """
    # Fetch all single-source rows
    result = await db.execute(
        select(ActivityRecord).where(
            ActivityRecord.user_id == user_id,
            func.jsonb_array_length(ActivityRecord.sources) == 1,
        )
    )
    singles = list(result.scalars().all())

    # Fetch all merged rows (sources length > 1)
    result2 = await db.execute(
        select(ActivityRecord).where(
            ActivityRecord.user_id == user_id,
            func.jsonb_array_length(ActivityRecord.sources) > 1,
        )
    )
    merged_rows = list(result2.scalars().all())

    # Build a set of (source, external_id) pairs already covered by merged rows
    covered: set[tuple[str, str]] = set()
    for m in merged_rows:
        for src, eid in (m.source_external_ids or {}).items():
            covered.add((src, str(eid)))

    deleted = 0
    for row in singles:
        src = row.source
        eid = str(row.external_id)
        if (src, eid) in covered:
            await db.delete(row)
            deleted += 1

    if deleted:
        await db.flush()
    return deleted


# ── Form / sleep upserts (delegated to domain modules) ────────────────────────
#
# Integration sync code (Intervals.icu / Garmin) calls these wrappers so it
# doesn't need to know which domain module owns each table.

async def upsert_wellness(
    db: AsyncSession, user_id: int, source: str, row: dict[str, Any]
) -> None:
    from app.modules.form.repository import upsert_form_record
    await upsert_form_record(db, user_id, source, row)


async def upsert_sleep(
    db: AsyncSession, user_id: int, source: str, row: dict[str, Any]
) -> None:
    from app.modules.sleep.repository import upsert_sleep_record
    await upsert_sleep_record(db, user_id, source, row)


# ── Activity streams ───────────────────────────────────────────────────────────

async def has_activity_stream(db: AsyncSession, activity_id: int) -> bool:
    result = await db.execute(
        select(ActivityStream.id).where(ActivityStream.activity_id == activity_id)
    )
    return result.scalar_one_or_none() is not None


async def upsert_activity_stream(
    db: AsyncSession,
    activity_id: int,
    external_id: str,
    channels: dict,
) -> None:
    """Insert or replace the stream data for an activity."""
    existing = await get_activity_stream(db, activity_id)
    merged_channels = channels
    chosen_external_id = external_id

    if existing is not None:
        merged_channels = _merge_stream_channels(existing.channels, channels)
        if _stream_payload_score(existing.channels) > _stream_payload_score(channels):
            chosen_external_id = existing.external_id

    sample_count = max(
        (len(v) for v in merged_channels.values() if isinstance(v, list)),
        default=0,
    )
    stmt = pg_insert(ActivityStream).values(
        activity_id=activity_id,
        external_id=chosen_external_id,
        channels=merged_channels,
        sample_count=sample_count,
        fetched_at=datetime.now(UTC),
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=["activity_id"],
        set_={
            "channels": stmt.excluded.channels,
            "sample_count": stmt.excluded.sample_count,
            "fetched_at": stmt.excluded.fetched_at,
        },
    )
    await db.execute(stmt)


async def get_activity_stream(
    db: AsyncSession, activity_id: int
) -> ActivityStream | None:
    result = await db.execute(
        select(ActivityStream).where(ActivityStream.activity_id == activity_id)
    )
    return result.scalar_one_or_none()


async def list_activities_for_report(
    db: AsyncSession,
    user_id: int,
    since: date,
) -> list[ActivityRecord]:
    """Return all activities since a given date, ordered newest first.
    Used by report generators that need the full activity list."""
    result = await db.execute(
        select(ActivityRecord)
        .where(ActivityRecord.user_id == user_id, ActivityRecord.date >= since)
        .order_by(ActivityRecord.date.desc())
    )
    return list(result.scalars().all())


async def list_activities_for_export(
    db: AsyncSession,
    user_id: int,
    start_date: date,
    end_date: date,
) -> list[tuple[ActivityRecord, ActivityStream | None]]:
    result = await db.execute(
        select(ActivityRecord, ActivityStream)
        .outerjoin(ActivityStream, ActivityStream.activity_id == ActivityRecord.id)
        .where(
            ActivityRecord.user_id == user_id,
            ActivityRecord.date >= start_date,
            ActivityRecord.date <= end_date,
        )
        .order_by(ActivityRecord.date.asc(), ActivityRecord.id.asc())
    )
    return list(result.all())


# ── Garmin workout tracking (app-created workouts) ─────────────────────────────

async def save_garmin_workout(
    db: AsyncSession,
    user_id: int,
    garmin_workout_id: str,
    name: str,
    sport_type: str = "cycling",
    estimated_duration_seconds: int | None = None,
    raw_payload: dict | None = None,
) -> GarminWorkout:
    """Persist a Garmin workout ID created by this app.

    Uses upsert so re-creating a workout with the same garmin_workout_id
    (unlikely but safe) updates its metadata instead of raising a conflict.
    """
    from sqlalchemy.dialects.postgresql import insert as pg_insert

    stmt = pg_insert(GarminWorkout).values(
        user_id=user_id,
        garmin_workout_id=garmin_workout_id,
        name=name,
        sport_type=sport_type,
        estimated_duration_seconds=estimated_duration_seconds,
        raw_payload=raw_payload,
    )
    stmt = stmt.on_conflict_do_update(
        constraint="uq_garmin_workouts_user_garmin_id",
        set_={
            "name": stmt.excluded.name,
            "sport_type": stmt.excluded.sport_type,
            "estimated_duration_seconds": stmt.excluded.estimated_duration_seconds,
            "raw_payload": stmt.excluded.raw_payload,
        },
    )
    await db.execute(stmt)
    await db.commit()

    result = await db.execute(
        select(GarminWorkout).where(
            GarminWorkout.user_id == user_id,
            GarminWorkout.garmin_workout_id == garmin_workout_id,
        )
    )
    return result.scalar_one()


async def list_user_garmin_workouts(
    db: AsyncSession, user_id: int
) -> list[GarminWorkout]:
    """Return all workouts created by this app for a given user, newest first."""
    result = await db.execute(
        select(GarminWorkout)
        .where(GarminWorkout.user_id == user_id)
        .order_by(GarminWorkout.created_at.desc())
    )
    return list(result.scalars().all())


async def get_user_garmin_workout(
    db: AsyncSession, user_id: int, garmin_workout_id: str
) -> GarminWorkout | None:
    result = await db.execute(
        select(GarminWorkout).where(
            GarminWorkout.user_id == user_id,
            GarminWorkout.garmin_workout_id == garmin_workout_id,
        )
    )
    return result.scalar_one_or_none()


async def delete_user_garmin_workout(
    db: AsyncSession, user_id: int, garmin_workout_id: str
) -> bool:
    """Remove the local tracking record for a Garmin workout. Returns True if found."""
    result = await db.execute(
        select(GarminWorkout).where(
            GarminWorkout.user_id == user_id,
            GarminWorkout.garmin_workout_id == garmin_workout_id,
        )
    )
    row = result.scalar_one_or_none()
    if row is None:
        return False
    await db.delete(row)
    await db.commit()
    return True
