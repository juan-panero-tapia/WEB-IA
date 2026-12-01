from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.preferences.models import UserPreference


async def list_preferences(db: AsyncSession, user_id: int) -> list[UserPreference]:
    rows = (
        await db.execute(
            select(UserPreference)
            .where(UserPreference.user_id == user_id)
            .order_by(UserPreference.key.asc())
        )
    ).scalars().all()
    return list(rows)


async def get_preference(db: AsyncSession, user_id: int, key: str) -> UserPreference | None:
    return (
        await db.execute(
            select(UserPreference).where(
                UserPreference.user_id == user_id,
                UserPreference.key == key,
            )
        )
    ).scalar_one_or_none()


async def upsert_preference(
    db: AsyncSession, user_id: int, key: str, value: Any
) -> UserPreference:
    pref = await get_preference(db, user_id, key)
    if pref is None:
        pref = UserPreference(user_id=user_id, key=key, value=value)
        db.add(pref)
    else:
        pref.value = value
    await db.commit()
    await db.refresh(pref)
    return pref


async def delete_preference(db: AsyncSession, user_id: int, key: str) -> bool:
    result = await db.execute(
        delete(UserPreference).where(
            UserPreference.user_id == user_id,
            UserPreference.key == key,
        )
    )
    await db.commit()
    return result.rowcount > 0
