from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import hash_password
from app.modules.athletes import repository
from app.modules.athletes.schemas import AthleteCreate, AthleteOut, AthleteUpdate, UserPermissionOut
from app.modules.auth import repository as auth_repository
from app.modules.auth.models import UserRole


async def list_athletes(db: AsyncSession, search: str | None, page: int, per_page: int) -> dict:
    profiles, total = await repository.list_athletes(db, search, page, per_page)
    return {
        "data": [AthleteOut.from_profile(p).model_dump() for p in profiles],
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


async def update_athlete(db: AsyncSession, user_id: int, body: AthleteUpdate) -> AthleteOut:
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")
    data = body.model_dump(exclude_unset=True)
    profile = await repository.update_profile(db, profile, data)
    return AthleteOut.from_profile(profile)


async def _require_athlete_profile(db: AsyncSession, user_id: int):
    profile = await repository.get_profile_by_user_id(db, user_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Athlete not found")
    if profile.user.role != UserRole.athlete:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This operation is only allowed on athlete accounts")
    return profile


async def deactivate_athlete(db: AsyncSession, user_id: int) -> None:
    await _require_athlete_profile(db, user_id)
    await repository.set_user_active(db, user_id, False)


async def activate_athlete(db: AsyncSession, user_id: int) -> None:
    await _require_athlete_profile(db, user_id)
    await repository.set_user_active(db, user_id, True)


async def approve_athlete(db: AsyncSession, user_id: int) -> None:
    await _require_athlete_profile(db, user_id)
    await repository.approve_user(db, user_id)


async def delete_athlete(db: AsyncSession, user_id: int) -> None:
    await _require_athlete_profile(db, user_id)
    await repository.delete_user(db, user_id)


async def reset_athlete_password(db: AsyncSession, user_id: int, new_password: str) -> None:
    await _require_athlete_profile(db, user_id)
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
