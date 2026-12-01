from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.measurements import repository
from app.modules.measurements.models import MeasurementDefinition
from app.modules.measurements.schemas import (
    MeasurementDefinitionIn,
    MeasurementDefinitionUpdate,
    MeasurementEntryIn,
)


def _def_out(d: MeasurementDefinition) -> dict:
    return {
        "id": d.id,
        "user_id": d.user_id,
        "name": d.name,
        "description": d.description,
        "color": d.color,
        "fields": d.fields or [],
        "created_at": d.created_at,
        "updated_at": d.updated_at,
    }


def _entry_out(entry, definition: MeasurementDefinition) -> dict:
    return {
        "id": entry.id,
        "user_id": entry.user_id,
        "definition_id": entry.definition_id,
        "definition_name": definition.name,
        "measured_at": entry.measured_at,
        "notes": entry.notes,
        "values": entry.values or {},
        "fields": definition.fields or [],
        "created_at": entry.created_at,
    }


# ── Definitions ────────────────────────────────────────────────────────────────

async def list_definitions(db: AsyncSession, user_id: int) -> list[dict]:
    rows = await repository.list_definitions(db, user_id)
    return [_def_out(r) for r in rows]


async def create_definition(
    db: AsyncSession, user_id: int, body: MeasurementDefinitionIn
) -> dict:
    fields = [f.model_dump() for f in body.fields]
    d = await repository.create_definition(
        db, user_id, body.name, body.description, body.color, fields
    )
    await db.commit()
    return _def_out(d)


async def update_definition(
    db: AsyncSession, def_id: int, user_id: int, body: MeasurementDefinitionUpdate
) -> dict:
    d = await repository.get_definition(db, def_id, user_id)
    if not d:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Measurement definition not found")
    data = body.model_dump(exclude_unset=True)
    if "fields" in data and data["fields"] is not None:
        data["fields"] = [f.model_dump() for f in body.fields]
    d = await repository.update_definition(db, d, data)
    await db.commit()
    return _def_out(d)


async def delete_definition(db: AsyncSession, def_id: int, user_id: int) -> None:
    deleted = await repository.delete_definition(db, def_id, user_id)
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Measurement definition not found")
    await db.commit()


# ── Entries ────────────────────────────────────────────────────────────────────

async def list_entries(
    db: AsyncSession,
    user_id: int,
    definition_id: int | None = None,
    days: int | None = None,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[dict], int]:
    rows, total = await repository.list_entries(db, user_id, definition_id, days, page, per_page)
    return [_entry_out(e, d) for e, d in rows], total


async def create_entry(db: AsyncSession, user_id: int, body: MeasurementEntryIn) -> dict:
    # Validate that the definition belongs to this user
    result = await db.execute(
        select(MeasurementDefinition).where(
            MeasurementDefinition.id == body.definition_id,
            MeasurementDefinition.user_id == user_id,
        )
    )
    definition = result.scalar_one_or_none()
    if not definition:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Measurement definition not found")

    measured_at = body.measured_at or datetime.now(timezone.utc)
    entry = await repository.create_entry(
        db, user_id, body.definition_id, measured_at, body.notes, body.values
    )
    await db.commit()
    return _entry_out(entry, definition)


async def delete_entry(db: AsyncSession, entry_id: int, user_id: int) -> None:
    deleted = await repository.delete_entry(db, entry_id, user_id)
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Measurement entry not found")
    await db.commit()
