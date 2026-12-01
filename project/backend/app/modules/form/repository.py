from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.form.models import FormRecord


async def upsert_form_record(
    db: AsyncSession, user_id: int, source: str, row: dict[str, Any]
) -> None:
    """Insert or update a daily form record. Called by integration sync code."""
    stmt = pg_insert(FormRecord).values(user_id=user_id, source=source, **row)
    stmt = stmt.on_conflict_do_update(
        index_elements=["user_id", "date", "source"],
        set_={
            c: stmt.excluded[c]
            for c in ("ctl", "atl", "tsb", "hrv", "resting_hr", "synced_at")
        },
    )
    await db.execute(stmt)


async def list_form_records(
    db: AsyncSession, user_id: int, limit: int | None = None
) -> list[FormRecord]:
    q = (
        select(FormRecord)
        .where(FormRecord.user_id == user_id)
        .order_by(FormRecord.date.desc())
    )
    if limit is not None:
        q = q.limit(limit)
    result = await db.execute(q)
    return list(result.scalars().all())


async def list_form_records_since(
    db: AsyncSession, user_id: int, since: date
) -> list[FormRecord]:
    result = await db.execute(
        select(FormRecord)
        .where(FormRecord.user_id == user_id, FormRecord.date >= since)
        .order_by(FormRecord.date.asc())
    )
    return list(result.scalars().all())
