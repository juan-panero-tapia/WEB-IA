from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import hash_password
from app.modules.athletes import repository
from app.modules.athletes.models import CoachAthlete
from app.modules.athletes.schemas import AthleteCreate, AthleteOut, AthleteUpdate, UserPermissionOut
from app.modules.auth import repository as auth_repository
from app.modules.auth.models import User, UserRole
from app.modules.ai_chat import repository as ai_usage_repository
from app.modules.integrations.models import IntegrationCredential
from app.core.config import settings
from app.shared.dates import local_today
from sqlalchemy import select


async def list_athletes(db: AsyncSession, search: str | None, page: int, per_page: int) -> dict:
    profiles, total = await repository.list_athletes(db, search, page, per_page)
    usage_by_user: dict[int, int] = {}
    if profiles:
        today = local_today()
        for p in profiles:
            row = await ai_usage_repository.get_daily_usage(db, p.user_id, today)
            usage_by_user[p.user_id] = (
                int(row.tokens_in + row.tokens_out) if row else 0
            )

    items = []
    for p in profiles:
        item = AthleteOut.from_profile(p)
        item.ai_tokens_used_today = usage_by_user.get(p.user_id, 0)
        items.append(item.model_dump())

    return {
        "data": items,
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


async def get_athlete(db: AsyncSession, user_id: int) -> AthleteOut:
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")
    return AthleteOut.from_profile(profile)


async def create_athlete(db: AsyncSession, body: AthleteCreate) -> AthleteOut:
    existing = await auth_repository.get_user_by_email(db, body.email)
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")
    profile = await repository.create_athlete(
        db,
        email=body.email,
        hashed_password=hash_password(body.password),
        first_name=body.first_name,
        last_name=body.last_name,
        birth_date=body.birth_date,
        phone=body.phone,
        ftp_watts=body.ftp_watts,
    )
    return AthleteOut.from_profile(profile)


async def update_athlete(
    db: AsyncSession, user_id: int, body: AthleteUpdate, allow_ai: bool = False
) -> AthleteOut:
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")
    data = body.model_dump(exclude_unset=True)

    # Cambio de email (solo admin, con comprobación de duplicado)
    new_email = data.pop("email", None)
    if new_email and new_email.lower() != (profile.user.email or "").lower():
        existing = await db.scalar(
            select(User.id).where(func.lower(User.email) == new_email.lower(), User.id != user_id)
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ya existe otro usuario con ese email",
            )
        profile.user.email = new_email.lower()
        await db.flush()

    if not allow_ai:
        data.pop("ai_enabled", None)
        data.pop("ai_daily_token_limit", None)
    profile = await repository.update_profile(db, profile, data)
    return AthleteOut.from_profile(profile)


async def get_full_profile(db: AsyncSession, user_id: int, viewer_role: str) -> dict:
    """Perfil agregado por apartados: personal, deportivo, integraciones e IA."""
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")

    role = getattr(profile.user.role, "value", str(profile.user.role))
    today = local_today()
    usage = await ai_usage_repository.get_daily_usage(db, user_id, today)
    used_today = int(usage.tokens_in + usage.tokens_out) if usage else 0
    daily_limit = int(profile.ai_daily_token_limit or settings.AI_DAILY_TOKEN_LIMIT)

    creds = (
        await db.execute(
            select(IntegrationCredential).where(IntegrationCredential.user_id == user_id)
        )
    ).scalars().all()
    configured = {c.service for c in creds if c.is_configured}

    integrations = {
        "garmin": "garmin" in configured,
        "intervals_icu": "intervals_icu" in configured,
        "strava": False,
    }
    if viewer_role == "admin":
        integrations["instagram"] = "instagram" in configured

    return {
        "user_id": profile.user_id,
        "email": profile.user.email,
        "role": role,
        "is_active": profile.user.is_active,
        "personal": {
            "first_name": profile.first_name,
            "last_name": profile.last_name,
            "birth_date": profile.birth_date,
            "phone": profile.phone,
            "bio": profile.bio,
        },
        "sport": {
            "ftp_watts": profile.ftp_watts,
            "cp_watts": profile.cp_watts,
            "frc_joules": profile.frc_joules,
            "max_heart_rate": profile.max_heart_rate,
            "power_zones": profile.power_zones,
            "hr_zones": profile.hr_zones,
        },
        "integrations": integrations,
        "ai": {
            "ai_enabled": bool(profile.ai_enabled),
            "daily_token_limit": daily_limit,
            "tokens_used_today": used_today,
            "tokens_in_today": int(usage.tokens_in) if usage else 0,
            "tokens_out_today": int(usage.tokens_out) if usage else 0,
            "requests_today": int(usage.requests) if usage else 0,
        },
    }


async def update_training_metrics(db: AsyncSession, user_id: int, body) -> AthleteOut:
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")
    data = body.model_dump(exclude_unset=True)
    if data.get("power_zones") is not None:
        data["power_zones"] = [z.model_dump() if hasattr(z, "model_dump") else z for z in data["power_zones"]]
    if data.get("hr_zones") is not None:
        data["hr_zones"] = [z.model_dump() if hasattr(z, "model_dump") else z for z in data["hr_zones"]]
    profile = await repository.update_profile(db, profile, data)
    return AthleteOut.from_profile(profile)


async def set_user_role(
    db: AsyncSession, actor_id: int, user_id: int, role: str
) -> AthleteOut:
    """Change a user's role (admin only). Keeps the athlete profile and data intact."""
    if user_id == actor_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No puedes cambiar tu propio rol",
        )
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")

    new_role = UserRole(role)
    user = profile.user
    if new_role != UserRole.coach:
        # Al dejar de ser entrenador se eliminan sus asignaciones como coach.
        await db.execute(delete(CoachAthlete).where(CoachAthlete.coach_id == user_id))
    user.role = new_role
    await db.commit()

    refreshed = await repository.get_profile_by_user_id(db, user_id)
    return AthleteOut.from_profile(refreshed)


async def _require_athlete_profile(db: AsyncSession, user_id: int):
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")
    return profile


async def _require_manageable_profile(db: AsyncSession, user_id: int):
    """Perfil sobre el que el admin puede actuar: atleta o entrenador, nunca admin."""
    profile = await _require_athlete_profile(db, user_id)
    if profile.user.role == UserRole.admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No se puede modificar una cuenta de administrador",
        )
    return profile


async def deactivate_athlete(db: AsyncSession, user_id: int) -> None:
    await _require_manageable_profile(db, user_id)
    await repository.set_user_active(db, user_id, False)


async def activate_athlete(db: AsyncSession, user_id: int) -> None:
    await _require_manageable_profile(db, user_id)
    await repository.set_user_active(db, user_id, True)


async def approve_athlete(db: AsyncSession, user_id: int) -> None:
    profile = await _require_manageable_profile(db, user_id)
    if profile.user.role != UserRole.athlete:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Solo se aprueban atletas")
    await repository.approve_user(db, user_id)


async def delete_athlete(db: AsyncSession, user_id: int) -> None:
    await _require_manageable_profile(db, user_id)
    await repository.delete_user(db, user_id)


async def reset_athlete_password(db: AsyncSession, user_id: int, new_password: str) -> None:
    await _require_manageable_profile(db, user_id)
    await repository.reset_password(db, user_id, hash_password(new_password))


async def get_my_profile(db: AsyncSession, user_id: int) -> AthleteOut:
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not set up yet. Contact your coach.",
        )
    return AthleteOut.from_profile(profile)


async def get_permissions(db: AsyncSession, user_id: int) -> UserPermissionOut:
    perm = await repository.get_permissions(db, user_id)
    return UserPermissionOut(user_id=user_id, features=perm.features if perm else {})


async def set_permissions(
    db: AsyncSession, user_id: int, features: dict[str, Any]
) -> UserPermissionOut:
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")
    perm = await repository.upsert_permissions(db, user_id, features)
    return UserPermissionOut(user_id=perm.user_id, features=perm.features)
