from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import CurrentUser, DB, ensure_athlete_read, get_current_user_payload, get_db
from app.modules.form import service
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
router = APIRouter(prefix="/form", tags=["form"])


@router.get("/power-curve")
async def my_power_curve(
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: Annotated[dict, Depends(get_current_user_payload)],
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
    offset_days: Annotated[int, Query(ge=0, le=3650)] = 0,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    sport: Annotated[str | None, Query(pattern="^(cycling|running|swimming|strength|other|all)$")] = None,
    discipline: Annotated[str | None, Query(pattern="^(road|mtb|gravel|indoor|all)$")] = None,
    power_meter: Annotated[str | None, Query(max_length=120)] = None,
):
    """Mean maximal power curve for all data, a period, or one activity."""
    return ok(
        await service.get_power_curve(
            db,
            int(payload["sub"]),
            days=days,
            offset_days=offset_days,
            activity_id=activity_id,
            sport=sport,
            discipline=discipline,
            power_meter=power_meter,
        )
    )


@router.get("/summary")
async def my_form_summary(
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: Annotated[dict, Depends(get_current_user_payload)],
):
    """Latest CTL/ATL/TSB/HRV/RHR + 7d rolling averages for HRV and RHR."""
    return ok(await service.get_summary(db, int(payload["sub"])))


@router.get("/timeline")
async def my_form_timeline(
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: Annotated[dict, Depends(get_current_user_payload)],
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
):
    """Daily form records ordered desc. Pass `days` to limit the window."""
    return ok(await service.list_timeline(db, int(payload["sub"]), days))


@router.get("/speed-curve")
async def my_speed_curve(
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: Annotated[dict, Depends(get_current_user_payload)],
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
    offset_days: Annotated[int, Query(ge=0, le=3650)] = 0,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    sport: Annotated[str | None, Query(pattern="^(running|swimming|cycling|all)$")] = "running",
):
    """Mejor velocidad media sostenida (m/s) por duración, para carrera."""
    return ok(
        await service.get_speed_curve(
            db,
            int(payload["sub"]),
            days=days,
            offset_days=offset_days,
            activity_id=activity_id,
            sport=sport,
        )
    )


@router.get("/{user_id}/speed-curve")
async def admin_speed_curve(
    user_id: int,
    payload: CurrentUser,
    db: DB,
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
    offset_days: Annotated[int, Query(ge=0, le=3650)] = 0,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    sport: Annotated[str | None, Query(pattern="^(running|swimming|cycling|all)$")] = "running",
):
    await ensure_athlete_read(payload, user_id, db)
    return ok(
        await service.get_speed_curve(
            db,
            user_id,
            days=days,
            offset_days=offset_days,
            activity_id=activity_id,
            sport=sport,
        )
    )


@router.get("/power-meters")
async def my_power_meters(
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: Annotated[dict, Depends(get_current_user_payload)],
):
    """Potenciómetros registrados en las actividades del usuario."""
    return ok(await service.list_power_meters(db, int(payload["sub"])))


@router.get("/{user_id}/power-meters")
async def admin_power_meters(
    user_id: int,
    payload: CurrentUser,
    db: DB,
):
    await ensure_athlete_read(payload, user_id, db)
    return ok(await service.list_power_meters(db, user_id))


# ── Admin: per-athlete views ───────────────────────────────────────────────────

@router.get("/{user_id}/power-curve")
async def admin_power_curve(
    user_id: int,
    payload: CurrentUser,
    db: DB,
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
    offset_days: Annotated[int, Query(ge=0, le=3650)] = 0,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    sport: Annotated[str | None, Query(pattern="^(cycling|running|swimming|strength|other|all)$")] = None,
    discipline: Annotated[str | None, Query(pattern="^(road|mtb|gravel|indoor|all)$")] = None,
    power_meter: Annotated[str | None, Query(max_length=120)] = None,
):
    await ensure_athlete_read(payload, user_id, db)
    return ok(
        await service.get_power_curve(
            db,
            user_id,
            days=days,
            offset_days=offset_days,
            activity_id=activity_id,
            sport=sport,
            discipline=discipline,
            power_meter=power_meter,
        )
    )


@router.get("/{user_id}/summary")
async def admin_form_summary(
    user_id: int,
    payload: CurrentUser,
    db: DB,
):
    await ensure_athlete_read(payload, user_id, db)
    return ok(await service.get_summary(db, user_id))


@router.get("/{user_id}/timeline")
async def admin_form_timeline(
    user_id: int,
    payload: CurrentUser,
    db: DB,
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
):
    await ensure_athlete_read(payload, user_id, db)
    return ok(await service.list_timeline(db, user_id, days))
