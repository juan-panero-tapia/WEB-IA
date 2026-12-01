from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import AdminUser, CurrentUser, DB
from app.modules.sleep import service
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
router = APIRouter(prefix="/sleep", tags=["sleep"])


@router.get("/summary")
async def my_sleep_summary(db: DB, payload: CurrentUser):
    return ok(await service.get_summary(db, int(payload["sub"])))


@router.get("/timeline")
async def my_sleep_timeline(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
):
    return ok(await service.list_timeline(db, int(payload["sub"]), days))


# ── Admin: per-athlete views ───────────────────────────────────────────────────

@router.get("/{user_id}/summary")
async def admin_sleep_summary(user_id: int, _: AdminUser, db: DB):
    return ok(await service.get_summary(db, user_id))


@router.get("/{user_id}/timeline")
async def admin_sleep_timeline(
    user_id: int,
    _: AdminUser,
    db: DB,
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
):
    return ok(await service.list_timeline(db, user_id, days))


@router.get("/night/{target_date}")
async def my_sleep_night(db: DB, payload: CurrentUser, target_date: date):
    from fastapi import HTTPException
    night = await service.get_night(db, int(payload["sub"]), target_date)
    if not night:
        raise HTTPException(status_code=404, detail="Sleep record not found for this date")
    return ok(night)


@router.get("/{user_id}/night/{target_date}")
async def admin_sleep_night(user_id: int, target_date: date, _: AdminUser, db: DB):
    from fastapi import HTTPException
    night = await service.get_night(db, user_id, target_date)
    if not night:
        raise HTTPException(status_code=404, detail="Sleep record not found for this athlete and date")
    return ok(night)
