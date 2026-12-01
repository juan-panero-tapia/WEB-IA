from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.core.deps import AdminUser, CurrentUser, DB, ensure_athlete_read
from app.modules.athletes import service
from app.modules.athletes.schemas import (
    AthleteCreate,
    AthleteUpdate,
    PasswordResetBody,
    RoleUpdate,
    TrainingMetricsUpdate,
    UserPermissionUpdate,
)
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
    ai_fields = {"ai_enabled", "ai_daily_token_limit"} & set(body.model_fields_set)
    if ai_fields:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo el administrador puede cambiar el acceso a la IA de un usuario",
        )
    profile = await service.update_athlete(db, int(payload["sub"]), body, allow_ai=False)
    return ok(profile.model_dump())


@router.get("/{athlete_id}/full-profile")
async def get_full_profile(athlete_id: int, db: DB, payload: CurrentUser):
    """Perfil completo por apartados: personal, deportivo, integraciones e IA."""
    await ensure_athlete_read(payload, athlete_id, db)
    data = await service.get_full_profile(db, athlete_id, payload.get("role", ""))
    return ok(data)


@router.get("/{athlete_id}")
async def get_athlete(athlete_id: int, db: DB, payload: CurrentUser):
    await ensure_athlete_read(payload, athlete_id, db)
    athlete = await service.get_athlete(db, athlete_id)
    return ok(athlete.model_dump())


@router.patch("/{athlete_id}")
async def update_athlete(athlete_id: int, body: AthleteUpdate, db: DB, _: AdminUser):
    athlete = await service.update_athlete(db, athlete_id, body, allow_ai=True)
    return ok(athlete.model_dump())


@router.post("/{athlete_id}/role")
async def set_athlete_role(athlete_id: int, body: RoleUpdate, db: DB, payload: AdminUser):
    """Convierte una cuenta en atleta, entrenador o admin (solo admin)."""
    athlete = await service.set_user_role(db, int(payload["sub"]), athlete_id, body.role)
    return ok(athlete.model_dump())


@router.patch("/{athlete_id}/training-metrics")
async def update_training_metrics(
    athlete_id: int, body: TrainingMetricsUpdate, db: DB, payload: CurrentUser
):
    """FTP, CP, FRC, FC máxima y zonas: admin, entrenador asignado o el propio atleta."""
    if payload.get("role") == "analyst":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="El analista solo tiene acceso de lectura",
        )
    await ensure_athlete_read(payload, athlete_id, db)
    athlete = await service.update_training_metrics(db, athlete_id, body)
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
