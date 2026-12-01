"""
AI Settings router — manage AI provider keys and access grants.

Routes (prefixed with /ai-settings):

  Athlete:
    GET    /ai-settings/my-keys              List own AI keys (masked)
    POST   /ai-settings/my-keys              Add own AI key
    PATCH  /ai-settings/my-keys/{id}         Update own key
    DELETE /ai-settings/my-keys/{id}         Delete own key
    GET    /ai-settings/my-access            Platform keys I can use (from grants)

  Admin:
    GET    /ai-settings/platform-keys        List platform keys (masked)
    POST   /ai-settings/platform-keys        Create platform key
    PATCH  /ai-settings/platform-keys/{id}   Update platform key
    DELETE /ai-settings/platform-keys/{id}   Delete platform key
    GET    /ai-settings/grants               List all grants
    POST   /ai-settings/grants               Grant athlete access to a platform key
    DELETE /ai-settings/grants/{id}          Revoke a grant
"""
from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.core.deps import AdminUser, CurrentUser, DB
from app.modules.ai_settings import repository as repo
from app.modules.ai_settings.models import AiProviderKey
from app.modules.ai_settings.schemas import (
    AiGrantIn,
    AiGrantOut,
    AiKeyIn,
    AiKeyOut,
    AiKeyUpdate,
    MyAiAccessOut,
    VALID_PROVIDERS,
)
from app.modules.athletes.models import AthleteProfile
from app.modules.auth.models import User
from app.modules.integrations.crypto import decrypt as fernet_decrypt
from app.modules.integrations.crypto import encrypt as fernet_encrypt
from app.shared.schemas import ok

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ai-settings", tags=["ai-settings"])


def _to_key_out(key: AiProviderKey, raw_key: str) -> AiKeyOut:
    return AiKeyOut(
        id=key.id,
        provider=key.provider,
        model=key.model,
        label=key.label,
        is_active=key.is_active,
        key_masked=repo._mask_key(raw_key),
        base_url=key.base_url,
        created_at=key.created_at,
        updated_at=key.updated_at,
    )


async def _get_athlete_info(db, user_id: int) -> tuple[str, str]:
    """Return (display_name, email) for a user_id."""
    user = await db.get(User, user_id)
    if not user:
        return (f"Usuario #{user_id}", "")
    result = await db.execute(
        select(AthleteProfile).where(AthleteProfile.user_id == user_id)
    )
    profile = result.scalar_one_or_none()
    name = (
        f"{profile.first_name} {profile.last_name}".strip()
        if profile
        else user.email.split("@")[0]
    )
    return name, user.email


# ── Athlete: own keys ─────────────────────────────────────────────────────────

@router.get("/my-keys")
async def list_my_keys(db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    keys = await repo.list_own_keys(db, user_id)
    items = []
    for k in keys:
        raw = fernet_decrypt(k.encrypted_key)["api_key"]
        items.append(_to_key_out(k, raw))
    return ok(items)


@router.post("/my-keys", status_code=201)
async def create_my_key(body: AiKeyIn, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    if body.provider not in VALID_PROVIDERS:
        raise HTTPException(
            status_code=422,
            detail=f"Proveedor no válido. Opciones: {', '.join(sorted(VALID_PROVIDERS))}",
        )
    encrypted = fernet_encrypt({"api_key": body.api_key})
    key = await repo.create_own_key(
        db,
        user_id=user_id,
        provider=body.provider,
        encrypted_key=encrypted,
        model=body.model,
        label=body.label,
        base_url=body.base_url,
    )
    await db.commit()
    return ok(_to_key_out(key, body.api_key))


@router.patch("/my-keys/{key_id}")
async def update_my_key(key_id: int, body: AiKeyUpdate, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    key = await repo.get_own_key(db, key_id, user_id)
    if not key:
        raise HTTPException(status_code=404, detail="Clave no encontrada")

    encrypted = fernet_encrypt({"api_key": body.api_key}) if body.api_key else None
    key = await repo.update_own_key(
        db,
        key,
        encrypted_key=encrypted,
        model=body.model,
        label=body.label,
        base_url=body.base_url,
        is_active=body.is_active,
    )
    await db.commit()
    raw = fernet_decrypt(key.encrypted_key)["api_key"]
    return ok(_to_key_out(key, raw))


@router.delete("/my-keys/{key_id}")
async def delete_my_key(key_id: int, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    key = await repo.get_own_key(db, key_id, user_id)
    if not key:
        raise HTTPException(status_code=404, detail="Clave no encontrada")
    await repo.delete_own_key(db, key)
    await db.commit()
    return ok({"deleted": True})


@router.get("/my-access")
async def get_my_access(db: DB, payload: CurrentUser):
    """List platform keys this athlete has been granted access to."""
    user_id = int(payload["sub"])
    grants = await repo.list_grants_for_athlete(db, user_id)
    items = []
    for g in grants:
        key = await repo.get_key_by_id(db, g.key_id)
        if key and key.is_active:
            items.append(
                MyAiAccessOut(
                    grant_id=g.id,
                    key_id=key.id,
                    key_label=key.label,
                    key_provider=key.provider,
                    key_model=key.model,
                    granted_at=g.granted_at,
                )
            )
    return ok(items)


# ── Admin: platform keys ───────────────────────────────────────────────────────

@router.get("/platform-keys")
async def list_platform_keys(db: DB, payload: AdminUser):
    keys = await repo.list_platform_keys(db)
    items = []
    for k in keys:
        raw = fernet_decrypt(k.encrypted_key)["api_key"]
        items.append(_to_key_out(k, raw))
    return ok(items)


@router.post("/platform-keys", status_code=201)
async def create_platform_key(body: AiKeyIn, db: DB, payload: AdminUser):
    if body.provider not in VALID_PROVIDERS:
        raise HTTPException(
            status_code=422,
            detail=f"Proveedor no válido. Opciones: {', '.join(sorted(VALID_PROVIDERS))}",
        )
    encrypted = fernet_encrypt({"api_key": body.api_key})
    key = await repo.create_platform_key(
        db,
        provider=body.provider,
        encrypted_key=encrypted,
        model=body.model,
        label=body.label,
        base_url=body.base_url,
    )
    await db.commit()
    await db.refresh(key)
    return ok(_to_key_out(key, body.api_key))


@router.patch("/platform-keys/{key_id}")
async def update_platform_key(key_id: int, body: AiKeyUpdate, db: DB, payload: AdminUser):
    key = await repo.get_platform_key(db, key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Clave no encontrada")

    encrypted = fernet_encrypt({"api_key": body.api_key}) if body.api_key else None
    key = await repo.update_platform_key(
        db,
        key,
        encrypted_key=encrypted,
        model=body.model,
        label=body.label,
        base_url=body.base_url,
        is_active=body.is_active,
    )
    # Leemos los valores ANTES del commit: tras el commit la sesion expira el objeto
    # y acceder a sus atributos provoca un lazy-load fuera de contexto async (MissingGreenlet).
    raw = fernet_decrypt(key.encrypted_key)["api_key"] if key.encrypted_key else ""
    await db.commit()
    await db.refresh(key)
    return ok(_to_key_out(key, raw))


@router.delete("/platform-keys/{key_id}")
async def delete_platform_key(key_id: int, db: DB, payload: AdminUser):
    key = await repo.get_platform_key(db, key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Clave no encontrada")
    await repo.delete_platform_key(db, key)
    await db.commit()
    return ok({"deleted": True})


# ── Admin: grants ─────────────────────────────────────────────────────────────

@router.get("/grants")
async def list_grants(db: DB, payload: AdminUser):
    grants = await repo.list_all_grants(db)
    items = []
    for g in grants:
        key = await repo.get_key_by_id(db, g.key_id)
        if not key:
            continue
        name, email = await _get_athlete_info(db, g.athlete_user_id)
        items.append(
            AiGrantOut(
                id=g.id,
                athlete_user_id=g.athlete_user_id,
                athlete_name=name,
                athlete_email=email,
                key_id=key.id,
                key_label=key.label,
                key_provider=key.provider,
                key_model=key.model,
                granted_at=g.granted_at,
            )
        )
    return ok(items)


@router.post("/grants", status_code=201)
async def create_grant(body: AiGrantIn, db: DB, payload: AdminUser):
    admin_id = int(payload["sub"])
    # Validate key is a platform key
    key = await repo.get_platform_key(db, body.key_id)
    if not key:
        raise HTTPException(status_code=404, detail="Clave de plataforma no encontrada")

    # Validate athlete exists
    athlete = await db.get(User, body.athlete_user_id)
    if not athlete:
        raise HTTPException(status_code=404, detail="Atleta no encontrado")

    try:
        grant = await repo.create_grant(
            db,
            athlete_user_id=body.athlete_user_id,
            key_id=body.key_id,
            granted_by_user_id=admin_id,
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise HTTPException(
            status_code=409, detail="Este atleta ya tiene acceso a esta clave"
        )

    name, email = await _get_athlete_info(db, body.athlete_user_id)
    return ok(
        AiGrantOut(
            id=grant.id,
            athlete_user_id=grant.athlete_user_id,
            athlete_name=name,
            athlete_email=email,
            key_id=key.id,
            key_label=key.label,
            key_provider=key.provider,
            key_model=key.model,
            granted_at=grant.granted_at,
        )
    )


@router.delete("/grants/{grant_id}")
async def revoke_grant(grant_id: int, db: DB, payload: AdminUser):
    grant = await repo.get_grant(db, grant_id)
    if not grant:
        raise HTTPException(status_code=404, detail="Acceso no encontrado")
    await repo.delete_grant(db, grant)
    await db.commit()
    return ok({"revoked": True})
