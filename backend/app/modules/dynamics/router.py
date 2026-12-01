from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.core.deps import DB, AdminUser, CurrentUser
from app.modules.dynamics import service
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
router = APIRouter(prefix="/dynamics", tags=["dynamics"])


# ── Own data ──────────────────────────────────────────────────────────────────


@router.get("/summary")
async def my_summary(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=3650)] = 90,
):
    """Relative evaluation summary: totals, recent scores, records, best power."""
    return ok(await service.get_summary(db, int(payload["sub"]), days))


@router.get("/records")
async def my_records(
    db: DB,
    payload: CurrentUser,
    discipline: Annotated[str, Query(pattern="^(cycling|running|swimming|walking|other)$")] = "cycling",
    days: Annotated[int, Query(ge=7, le=3650)] = 365,
):
    """Best power / best distance board with all-time and period holders."""
    return ok(await service.get_record_board(db, int(payload["sub"]), discipline=discipline, days=days))


@router.get("/activity/{activity_id}")
async def my_activity_report(
    activity_id: int,
    db: DB,
    payload: CurrentUser,
):
    """Relative evaluation of one activity against the athlete's history."""
    report = await service.get_activity_report(db, int(payload["sub"]), activity_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    return ok(report)


@router.get("/activity/{activity_id}/coach")
async def my_coach_reading(
    activity_id: int,
    db: DB,
    payload: CurrentUser,
    refresh: Annotated[bool, Query()] = False,
):
    """AI coach reading for one activity, cached after the first generation."""
    reading = await service.get_coach_reading(db, int(payload["sub"]), activity_id, refresh=refresh)
    if reading is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    return ok(reading)


@router.get("/pedaling")
async def my_pedaling(
    db: DB,
    payload: CurrentUser,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    days: Annotated[int, Query(ge=7, le=3650)] = 365,
):
    """Pedal smoothness, torque effectiveness, L/R balance and dynamic efficiency."""
    return ok(await service.get_pedaling(db, int(payload["sub"]), activity_id=activity_id, days=days))


@router.get("/running")
async def my_running_dynamics(
    db: DB,
    payload: CurrentUser,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    days: Annotated[int, Query(ge=7, le=3650)] = 365,
):
    """Running form: oscillation, ground contact, vertical ratio, stride, cadence."""
    return ok(await service.get_running_dynamics(db, int(payload["sub"]), activity_id=activity_id, days=days))


@router.post("/refresh")
async def refresh_my_evaluations(
    db: DB,
    payload: CurrentUser,
    activity_ids: list[int] | None = None,
):
    """Recompute cached evaluations (useful after a manual import)."""
    return ok(await service.refresh_evaluations(db, int(payload["sub"]), activity_ids))


# ── Admin: per-athlete views ──────────────────────────────────────────────────


@router.get("/{user_id}/summary")
async def admin_summary(
    user_id: int,
    db: DB,
    _: AdminUser,
    days: Annotated[int, Query(ge=7, le=3650)] = 90,
):
    return ok(await service.get_summary(db, user_id, days))


@router.get("/{user_id}/records")
async def admin_records(
    user_id: int,
    db: DB,
    _: AdminUser,
    discipline: Annotated[str, Query(pattern="^(cycling|running|swimming|walking|other)$")] = "cycling",
    days: Annotated[int, Query(ge=7, le=3650)] = 365,
):
    return ok(await service.get_record_board(db, user_id, discipline=discipline, days=days))


@router.get("/{user_id}/activity/{activity_id}")
async def admin_activity_report(
    user_id: int,
    activity_id: int,
    db: DB,
    _: AdminUser,
):
    report = await service.get_activity_report(db, user_id, activity_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    return ok(report)


@router.get("/{user_id}/activity/{activity_id}/coach")
async def admin_coach_reading(
    user_id: int,
    activity_id: int,
    db: DB,
    _: AdminUser,
    refresh: Annotated[bool, Query()] = False,
):
    reading = await service.get_coach_reading(db, user_id, activity_id, refresh=refresh)
    if reading is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")
    return ok(reading)


@router.get("/{user_id}/pedaling")
async def admin_pedaling(
    user_id: int,
    db: DB,
    _: AdminUser,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    days: Annotated[int, Query(ge=7, le=3650)] = 365,
):
    return ok(await service.get_pedaling(db, user_id, activity_id=activity_id, days=days))


@router.get("/{user_id}/running")
async def admin_running_dynamics(
    user_id: int,
    db: DB,
    _: AdminUser,
    activity_id: Annotated[int | None, Query(ge=1)] = None,
    days: Annotated[int, Query(ge=7, le=3650)] = 365,
):
    return ok(await service.get_running_dynamics(db, user_id, activity_id=activity_id, days=days))


@router.post("/{user_id}/refresh")
async def admin_refresh(
    user_id: int,
    db: DB,
    _: AdminUser,
    activity_ids: list[int] | None = None,
):
    return ok(await service.refresh_evaluations(db, user_id, activity_ids))
