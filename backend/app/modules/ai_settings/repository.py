"""
Database access layer for the AI Settings module.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ai_settings.models import AiAccessGrant, AiProviderKey


# ── Helpers ────────────────────────────────────────────────────────────────────

def _mask_key(raw: str) -> str:
    """Return a display-safe masked version of an API key."""
    if len(raw) <= 12:
        return f"{raw[:4]}****"
    return f"{raw[:6]}****{raw[-4:]}"


# ── Own keys (athlete-owned, user_id = athlete) ────────────────────────────────

async def list_own_keys(db: AsyncSession, user_id: int) -> list[AiProviderKey]:
    result = await db.execute(
        select(AiProviderKey)
        .where(AiProviderKey.user_id == user_id)
        .order_by(AiProviderKey.created_at.desc())
    )
    return list(result.scalars().all())


async def get_own_key(db: AsyncSession, key_id: int, user_id: int) -> AiProviderKey | None:
    result = await db.execute(
        select(AiProviderKey).where(
            AiProviderKey.id == key_id,
            AiProviderKey.user_id == user_id,
        )
    )
    return result.scalar_one_or_none()


async def get_active_own_key(db: AsyncSession, user_id: int) -> AiProviderKey | None:
    """Return the first active personal key for the given user."""
    result = await db.execute(
        select(AiProviderKey)
        .where(
            AiProviderKey.user_id == user_id,
            AiProviderKey.is_active.is_(True),
        )
        .order_by(AiProviderKey.updated_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def create_own_key(
    db: AsyncSession,
    user_id: int,
    provider: str,
    encrypted_key: str,
    model: str,
    label: str,
    base_url: str | None,
) -> AiProviderKey:
    key = AiProviderKey(
        user_id=user_id,
        provider=provider,
        encrypted_key=encrypted_key,
        model=model,
        label=label,
        base_url=base_url,
        is_active=True,
    )
    db.add(key)
    await db.flush()
    return key


async def update_own_key(
    db: AsyncSession,
    key: AiProviderKey,
    *,
    encrypted_key: str | None = None,
    model: str | None = None,
    label: str | None = None,
    base_url: str | None = None,
    is_active: bool | None = None,
) -> AiProviderKey:
    if encrypted_key is not None:
        key.encrypted_key = encrypted_key
    if model is not None:
        key.model = model
    if label is not None:
        key.label = label
    if base_url is not None:
        key.base_url = base_url
    if is_active is not None:
        key.is_active = is_active
    db.add(key)
    await db.flush()
    return key


async def delete_own_key(db: AsyncSession, key: AiProviderKey) -> None:
    await db.delete(key)
    await db.flush()


# ── Platform keys (admin-owned, user_id = NULL) ────────────────────────────────

async def list_platform_keys(db: AsyncSession) -> list[AiProviderKey]:
    result = await db.execute(
        select(AiProviderKey)
        .where(AiProviderKey.user_id.is_(None))
        .order_by(AiProviderKey.created_at.desc())
    )
    return list(result.scalars().all())


async def get_platform_key(db: AsyncSession, key_id: int) -> AiProviderKey | None:
    result = await db.execute(
        select(AiProviderKey).where(
            AiProviderKey.id == key_id,
            AiProviderKey.user_id.is_(None),
        )
    )
    return result.scalar_one_or_none()


async def create_platform_key(
    db: AsyncSession,
    provider: str,
    encrypted_key: str,
    model: str,
    label: str,
    base_url: str | None,
) -> AiProviderKey:
    key = AiProviderKey(
        user_id=None,
        provider=provider,
        encrypted_key=encrypted_key,
        model=model,
        label=label,
        base_url=base_url,
        is_active=True,
    )
    db.add(key)
    await db.flush()
    return key


async def update_platform_key(
    db: AsyncSession,
    key: AiProviderKey,
    *,
    encrypted_key: str | None = None,
    model: str | None = None,
    label: str | None = None,
    base_url: str | None = None,
    is_active: bool | None = None,
) -> AiProviderKey:
    if encrypted_key is not None:
        key.encrypted_key = encrypted_key
    if model is not None:
        key.model = model
    if label is not None:
        key.label = label
    if base_url is not None:
        key.base_url = base_url
    if is_active is not None:
        key.is_active = is_active
    db.add(key)
    await db.flush()
    return key


async def delete_platform_key(db: AsyncSession, key: AiProviderKey) -> None:
    await db.delete(key)
    await db.flush()


# ── Access grants ──────────────────────────────────────────────────────────────

async def list_all_grants(db: AsyncSession) -> list[AiAccessGrant]:
    result = await db.execute(
        select(AiAccessGrant).order_by(AiAccessGrant.granted_at.desc())
    )
    return list(result.scalars().all())


async def list_grants_for_athlete(
    db: AsyncSession, athlete_user_id: int
) -> list[AiAccessGrant]:
    result = await db.execute(
        select(AiAccessGrant)
        .where(AiAccessGrant.athlete_user_id == athlete_user_id)
        .order_by(AiAccessGrant.granted_at.desc())
    )
    return list(result.scalars().all())


async def get_grant(db: AsyncSession, grant_id: int) -> AiAccessGrant | None:
    result = await db.execute(
        select(AiAccessGrant).where(AiAccessGrant.id == grant_id)
    )
    return result.scalar_one_or_none()


async def get_active_granted_key(
    db: AsyncSession, athlete_user_id: int
) -> AiProviderKey | None:
    """
    Return the platform key the athlete has been granted access to.
    Prefer the most recently granted active key.
    """
    result = await db.execute(
        select(AiProviderKey)
        .join(AiAccessGrant, AiAccessGrant.key_id == AiProviderKey.id)
        .where(
            AiAccessGrant.athlete_user_id == athlete_user_id,
            AiProviderKey.is_active.is_(True),
            AiProviderKey.user_id.is_(None),  # must be a platform key
        )
        .order_by(AiAccessGrant.granted_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def create_grant(
    db: AsyncSession,
    athlete_user_id: int,
    key_id: int,
    granted_by_user_id: int,
) -> AiAccessGrant:
    grant = AiAccessGrant(
        athlete_user_id=athlete_user_id,
        key_id=key_id,
        granted_by_user_id=granted_by_user_id,
    )
    db.add(grant)
    await db.flush()
    return grant


async def delete_grant(db: AsyncSession, grant: AiAccessGrant) -> None:
    await db.delete(grant)
    await db.flush()


async def get_key_by_id(db: AsyncSession, key_id: int) -> AiProviderKey | None:
    result = await db.execute(
        select(AiProviderKey).where(AiProviderKey.id == key_id)
    )
    return result.scalar_one_or_none()
