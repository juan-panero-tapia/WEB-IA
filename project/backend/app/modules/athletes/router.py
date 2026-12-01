from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import AdminUser, CurrentUser, DB
from app.modules.athletes import service
from app.modules.athletes.schemas import AthleteCreate, AthleteUpdate, PasswordResetBody, UserPermissionUpdate
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
# Note: /me must stay declared before /{athlete_id} to avoid routing conflicts.
router = APIRouter(prefix="/athletes", tags=["athletes"])


@router.get("")
async def list_athletes(
    db: DB,
    _: AdminUser,
    search: Annotated[str | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
):
    return await service.list_athletes(db, search, page, per_page)


@router.post("", status_code=201)
async def create_athlete(body: AthleteCreate, db: DB, _: AdminUser):
    athlete = await service.create_athlete(db, body)
    return ok(athlete.model_dump())


@router.get("/me")
async def my_profile(payload: CurrentUser, db: DB):
    profile = await service.get_my_profile(db, int(payload["sub"]))
    return ok(profile.model_dump())


@router.patch("/me")
async def update_my_profile(payload: CurrentUser, body: AthleteUpdate, db: DB):
    profile = await service.update_athlete(db, int(payload["sub"]), body)
    return ok(profile.model_dump())


@router.get("/{athlete_id}")
async def get_athlete(athlete_id: int, db: DB, _: AdminUser):
    athlete = await service.get_athlete(db, athlete_id)
    return ok(athlete.model_dump())


@router.patch("/{athlete_id}")
async def update_athlete(athlete_id: int, body: AthleteUpdate, db: DB, _: AdminUser):
    athlete = await service.update_athlete(db, athlete_id, body)
    return ok(athlete.model_dump())


@router.post("/{athlete_id}/deactivate")
async def deactivate_athlete(athlete_id: int, db: DB, _: AdminUser):
    await service.deactivate_athlete(db, athlete_id)
    return ok({"message": "Athlete deactivated"})


@router.post("/{athlete_id}/activate")
async def activate_athlete(athlete_id: int, db: DB, _: AdminUser):
    await service.activate_athlete(db, athlete_id)
    return ok({"message": "Athlete activated"})


@router.post("/{athlete_id}/approve")
async def approve_athlete(athlete_id: int, db: DB, _: AdminUser):
    await service.approve_athlete(db, athlete_id)
    return ok({"message": "Athlete approved"})


@router.delete("/{athlete_id}", status_code=204)
async def delete_athlete(athlete_id: int, db: DB, _: AdminUser):
    await service.delete_athlete(db, athlete_id)


@router.post("/{athlete_id}/reset-password")
async def reset_athlete_password(athlete_id: int, body: PasswordResetBody, db: DB, _: AdminUser):
    await service.reset_athlete_password(db, athlete_id, body.new_password)
    return ok({"message": "Password updated"})


@router.get("/{athlete_id}/permissions")
async def get_permissions(athlete_id: int, db: DB, _: AdminUser):
    perms = await service.get_permissions(db, athlete_id)
    return ok(perms.model_dump())


@router.patch("/{athlete_id}/permissions")
async def set_permissions(athlete_id: int, body: UserPermissionUpdate, db: DB, _: AdminUser):
    perms = await service.set_permissions(db, athlete_id, body.features)
    return ok(perms.model_dump())
