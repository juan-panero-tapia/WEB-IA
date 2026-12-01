from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import CurrentUser, DB, ensure_athlete_read
from app.modules.measurements import service
from app.modules.measurements.schemas import (
    MeasurementDefinitionIn,
    MeasurementDefinitionUpdate,
    MeasurementEntryIn,
)
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
# Route order: /definitions and /entries MUST be before /{user_id} to avoid conflicts.
router = APIRouter(prefix="/measurements", tags=["measurements"])


# ── Own definitions ────────────────────────────────────────────────────────────

@router.get("/definitions")
async def list_my_definitions(payload: CurrentUser, db: DB):
    """List all measurement definitions owned by the current user."""
    return ok(await service.list_definitions(db, int(payload["sub"])))


@router.post("/definitions", status_code=201)
async def create_my_definition(body: MeasurementDefinitionIn, payload: CurrentUser, db: DB):
    """Create a new measurement definition with configurable fields."""
    return ok(await service.create_definition(db, int(payload["sub"]), body))


@router.patch("/definitions/{def_id}")
async def update_my_definition(
    def_id: int, body: MeasurementDefinitionUpdate, payload: CurrentUser, db: DB
):
    """Update a measurement definition (name, description, color or fields)."""
    return ok(await service.update_definition(db, def_id, int(payload["sub"]), body))


@router.delete("/definitions/{def_id}", status_code=204)
async def delete_my_definition(def_id: int, payload: CurrentUser, db: DB):
    """Delete a measurement definition and all its recorded entries."""
    await service.delete_definition(db, def_id, int(payload["sub"]))


# ── Own entries ────────────────────────────────────────────────────────────────

@router.get("/entries")
async def list_my_entries(
    payload: CurrentUser,
    db: DB,
    definition_id: Annotated[int | None, Query(description="Filter by definition")] = None,
    days: Annotated[int | None, Query(ge=1, le=3650, description="Limit to last N days")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 50,
):
    """List recorded measurement entries, newest first. Optionally filter by definition or time window."""
    data, total = await service.list_entries(
        db, int(payload["sub"]), definition_id, days, page, per_page
    )
    return {"data": data, "meta": {"total": total, "page": page, "per_page": per_page}, "error": None}


@router.post("/entries", status_code=201)
async def create_my_entry(body: MeasurementEntryIn, payload: CurrentUser, db: DB):
    """Record a new measurement entry. measured_at defaults to now() if omitted."""
    return ok(await service.create_entry(db, int(payload["sub"]), body))


@router.delete("/entries/{entry_id}", status_code=204)
async def delete_my_entry(entry_id: int, payload: CurrentUser, db: DB):
    """Delete a single recorded measurement entry."""
    await service.delete_entry(db, entry_id, int(payload["sub"]))


# ── Admin: per-athlete views ───────────────────────────────────────────────────

@router.get("/{user_id}/definitions")
async def admin_list_definitions(user_id: int, payload: CurrentUser, db: DB):
    """Admin/assigned coach: list all measurement definitions for an athlete."""
    await ensure_athlete_read(payload, user_id, db)
    return ok(await service.list_definitions(db, user_id))


@router.get("/{user_id}/entries")
async def admin_list_entries(
    user_id: int,
    payload: CurrentUser,
    db: DB,
    definition_id: Annotated[int | None, Query()] = None,
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 50,
):
    """Admin/assigned coach: list measurement entries for an athlete."""
    await ensure_athlete_read(payload, user_id, db)
    data, total = await service.list_entries(db, user_id, definition_id, days, page, per_page)
    return {"data": data, "meta": {"total": total, "page": page, "per_page": per_page}, "error": None}
