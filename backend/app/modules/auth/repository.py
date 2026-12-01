from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.athletes.models import AthleteProfile, UserPermission
from app.modules.auth.models import User, UserRole


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    result = await db.execute(select(User).where(User.email == email))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: int) -> User | None:
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def create_user(db: AsyncSession, email: str, hashed_password: str, role: str) -> User:
    user = User(email=email, hashed_password=hashed_password, role=role)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def update_password(db: AsyncSession, user_id: int, hashed_password: str) -> None:
    user = await db.get(User, user_id)
    if user:
        user.hashed_password = hashed_password
        await db.commit()


async def register_user(
    db: AsyncSession,
    email: str,
    hashed_password: str,
    first_name: str,
    last_name: str,
) -> User:
    """Create a new athlete user with a 5-day trial access window."""
    expires_at = datetime.now(timezone.utc) + timedelta(days=5)
    user = User(
        email=email,
        hashed_password=hashed_password,
        role=UserRole.athlete,
        access_expires_at=expires_at,
    )
    db.add(user)
    await db.flush()

    profile = AthleteProfile(
        user_id=user.id,
        first_name=first_name,
        last_name=last_name,
    )
    db.add(profile)

    perm = UserPermission(user_id=user.id, features={})
    db.add(perm)

    await db.commit()
    await db.refresh(user)
    return user
