from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.measurements.models import MeasurementDefinition, MeasurementEntry


# ── Definitions ────────────────────────────────────────────────────────────────

async def list_definitions(db: AsyncSession, user_id: int) -> list[MeasurementDefinition]:
    result = await db.execute(
        select(MeasurementDefinition)
        .where(MeasurementDefinition.user_id == user_id)
        .order_by(MeasurementDefinition.name)
    )
    return list(result.scalars().all())


async def get_definition(
    db: AsyncSession, def_id: int, user_id: int
) -> MeasurementDefinition | None:
    result = await db.execute(
        select(MeasurementDefinition).where(
            MeasurementDefinition.id == def_id,
            MeasurementDefinition.user_id == user_id,
        )
    )
    return result.scalar_one_or_none()


async def create_definition(
    db: AsyncSession,
    user_id: int,
    name: str,
    description: str | None,
    color: str | None,
    fields: list[dict],
) -> MeasurementDefinition:
    d = MeasurementDefinition(
        user_id=user_id, name=name, description=description, color=color, fields=fields
    )
    db.add(d)
    await db.flush()
    await db.refresh(d)
    return d


async def update_definition(
    db: AsyncSession, d: MeasurementDefinition, data: dict
) -> MeasurementDefinition:
    for k, v in data.items():
        setattr(d, k, v)
    db.add(d)
    await db.flush()
    await db.refresh(d)
    return d


async def delete_definition(db: AsyncSession, def_id: int, user_id: int) -> bool:
    result = await db.execute(
        delete(MeasurementDefinition).where(
            MeasurementDefinition.id == def_id,
            MeasurementDefinition.user_id == user_id,
        )
    )
    return result.rowcount > 0


# ── Entries ────────────────────────────────────────────────────────────────────

async def list_entries(
    db: AsyncSession,
    user_id: int,
    definition_id: int | None = None,
    days: int | None = None,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[tuple[MeasurementEntry, MeasurementDefinition]], int]:
    q = (
        select(MeasurementEntry, MeasurementDefinition)
        .join(MeasurementDefinition, MeasurementEntry.definition_id == MeasurementDefinition.id)
        .where(MeasurementEntry.user_id == user_id)
    )
    if definition_id is not None:
        q = q.where(MeasurementEntry.definition_id == definition_id)
    if days is not None:
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        q = q.where(MeasurementEntry.measured_at >= cutoff)

    count_q = select(func.count()).select_from(q.subquery())
    total = (await db.execute(count_q)).scalar_one()

    rows = (
        await db.execute(
            q.order_by(desc(MeasurementEntry.measured_at))
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    ).all()
    return [(r[0], r[1]) for r in rows], total


async def create_entry(
    db: AsyncSession,
    user_id: int,
    definition_id: int,
    measured_at: datetime,
    notes: str | None,
    values: dict,
) -> MeasurementEntry:
    e = MeasurementEntry(
        user_id=user_id,
        definition_id=definition_id,
        measured_at=measured_at,
        notes=notes,
        values=values,
    )
    db.add(e)
    await db.flush()
    await db.refresh(e)
    return e


async def delete_entry(db: AsyncSession, entry_id: int, user_id: int) -> bool:
    result = await db.execute(
        delete(MeasurementEntry).where(
            MeasurementEntry.id == entry_id,
            MeasurementEntry.user_id == user_id,
        )
    )
    return result.rowcount > 0
