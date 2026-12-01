from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.sleep.models import SleepRecord


async def upsert_sleep_record(
    db: AsyncSession, user_id: int, source: str, row: dict[str, Any]
) -> None:
    """Insert or update a nightly sleep record. Called by integration sync code."""
    stmt = pg_insert(SleepRecord).values(user_id=user_id, source=source, **row)
    stmt = stmt.on_conflict_do_update(
        index_elements=["user_id", "date", "source"],
        set_={
            c: stmt.excluded[c]
            for c in (
                "total_sleep_seconds", "deep_sleep_seconds", "rem_sleep_seconds",
                "light_sleep_seconds", "awake_count", "avg_spo2", "avg_heart_rate",
                "avg_respiration", "sleep_score", "sleep_start_utc", "sleep_levels_raw",
                "synced_at",
            )
        },
    )
    await db.execute(stmt)


async def list_sleep_records(
    db: AsyncSession, user_id: int, limit: int | None = None
) -> list[SleepRecord]:
    q = (
        select(SleepRecord)
        .where(SleepRecord.user_id == user_id)
        .order_by(SleepRecord.date.desc())
    )
    if limit is not None:
        q = q.limit(limit)
    result = await db.execute(q)
    return list(result.scalars().all())


async def list_sleep_records_since(
    db: AsyncSession, user_id: int, since: date
) -> list[SleepRecord]:
    result = await db.execute(
        select(SleepRecord)
        .where(SleepRecord.user_id == user_id, SleepRecord.date >= since)
        .order_by(SleepRecord.date.asc())
    )
    return list(result.scalars().all())
