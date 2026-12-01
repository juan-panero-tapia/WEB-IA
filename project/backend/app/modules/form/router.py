from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user_payload, get_db, require_admin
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
):
    """Mean maximal power curve for all data, a period, or one activity."""
    return ok(
        await service.get_power_curve(
            db,
            int(payload["sub"]),
            days=days,
            offset_days=offset_days,
            activity_id=activity_id,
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


# ── Admin: per-athlete views ───────────────────────────────────────────────────

@router.get("/{user_id}/power-curve")
async def admin_power_curve(
    user_id: int,
    _: Annotated[dict, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
    offset_days: Annotated[int, Query(ge=0, le=3650)] = 0,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
):
    return ok(
        await service.get_power_curve(
            db,
            user_id,
            days=days,
            offset_days=offset_days,
            activity_id=activity_id,
        )
    )


@router.get("/{user_id}/summary")
async def admin_form_summary(
    user_id: int,
    _: Annotated[dict, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    return ok(await service.get_summary(db, user_id))


@router.get("/{user_id}/timeline")
async def admin_form_timeline(
    user_id: int,
    _: Annotated[dict, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
):
    return ok(await service.list_timeline(db, user_id, days))
