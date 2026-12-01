from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.modules.athletes.models import AthleteProfile, UserPermission
from app.modules.auth.models import User, UserRole


async def _load_profile(db: AsyncSession, profile_id: int) -> AthleteProfile:
    result = await db.execute(
        select(AthleteProfile)
        .where(AthleteProfile.id == profile_id)
        .options(joinedload(AthleteProfile.user))
    )
    return result.scalar_one()


async def list_athletes(
    db: AsyncSession, search: str | None, page: int, per_page: int
) -> tuple[list[AthleteProfile], int]:
    filters = []
    if search:
        term = f"%{search}%"
        filters.append(
            or_(
                AthleteProfile.first_name.ilike(term),
                AthleteProfile.last_name.ilike(term),
                User.email.ilike(term),
            )
        )

    count_q = (
        select(func.count(AthleteProfile.id))
        .join(User, AthleteProfile.user_id == User.id)
        .where(*filters)
    )
    total = await db.scalar(count_q)

    data_q = (
        select(AthleteProfile)
        .join(User, AthleteProfile.user_id == User.id)
        .options(joinedload(AthleteProfile.user))
        .where(*filters)
        .order_by(AthleteProfile.last_name, AthleteProfile.first_name)
        .offset((page - 1) * per_page)
        .limit(per_page)
    )

    profiles = (await db.execute(data_q)).scalars().all()
    return list(profiles), total or 0


async def get_profile_by_user_id(db: AsyncSession, user_id: int) -> AthleteProfile | None:
    result = await db.execute(
        select(AthleteProfile)
        .where(AthleteProfile.user_id == user_id)
        .options(joinedload(AthleteProfile.user))
    )
    return result.scalar_one_or_none()


async def create_athlete(
    db: AsyncSession,
    email: str,
    hashed_password: str,
    first_name: str,
    last_name: str,
    birth_date: Any = None,
    phone: str | None = None,
    ftp_watts: int | None = None,
) -> AthleteProfile:
    user = User(email=email, hashed_password=hashed_password, role=UserRole.athlete)
    db.add(user)
    await db.flush()

    profile = AthleteProfile(
        user_id=user.id,
        first_name=first_name,
        last_name=last_name,
        birth_date=birth_date,
        phone=phone,
        ftp_watts=ftp_watts,
    )
    db.add(profile)

    perm = UserPermission(user_id=user.id, features={})
    db.add(perm)

    await db.commit()
    return await _load_profile(db, profile.id)


async def update_profile(db: AsyncSession, profile: AthleteProfile, data: dict) -> AthleteProfile:
    for field, value in data.items():
        setattr(profile, field, value)
    await db.commit()
    return await _load_profile(db, profile.id)


async def set_user_active(db: AsyncSession, user_id: int, is_active: bool) -> None:
    user = await db.get(User, user_id)
    if user:
        user.is_active = is_active
        await db.commit()


async def approve_user(db: AsyncSession, user_id: int) -> None:
    """Remove trial expiry — grant permanent access."""
    user = await db.get(User, user_id)
    if user:
        user.access_expires_at = None
        await db.commit()


async def delete_user(db: AsyncSession, user_id: int) -> None:
    user = await db.get(User, user_id)
    if user:
        await db.delete(user)
        await db.commit()


async def reset_password(db: AsyncSession, user_id: int, hashed_password: str) -> None:
    user = await db.get(User, user_id)
    if user:
        user.hashed_password = hashed_password
        await db.commit()


async def get_permissions(db: AsyncSession, user_id: int) -> UserPermission | None:
    result = await db.execute(
        select(UserPermission).where(UserPermission.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def upsert_permissions(
    db: AsyncSession, user_id: int, features: dict[str, Any]
) -> UserPermission:
    perm = (
        await db.execute(select(UserPermission).where(UserPermission.user_id == user_id))
    ).scalar_one_or_none()

    if perm:
        perm.features = features
    else:
        perm = UserPermission(user_id=user_id, features=features)
        db.add(perm)

    await db.commit()
    await db.refresh(perm)
    return perm
