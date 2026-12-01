from fastapi import APIRouter, HTTPException

from app.core.deps import DB, CurrentUser
from app.modules.preferences import repository
from app.modules.preferences.schemas import PreferenceIn, PreferenceOut
from app.shared.schemas import ok

router = APIRouter(prefix="/preferences", tags=["preferences"])


def _user_id(payload: dict) -> int:
    try:
        return int(payload.get("sub", 0))
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Usuario no válido")


def _out(pref) -> dict:
    return PreferenceOut(key=pref.key, value=pref.value, updated_at=pref.updated_at).model_dump()


@router.get("")
async def list_preferences(payload: CurrentUser, db: DB):
    """Todas las preferencias del usuario autenticado."""
    prefs = await repository.list_preferences(db, _user_id(payload))
    return ok([_out(p) for p in prefs])


@router.get("/{key}")
async def get_preference(key: str, payload: CurrentUser, db: DB):
    pref = await repository.get_preference(db, _user_id(payload), key)
    if pref is None:
        raise HTTPException(status_code=404, detail="Preferencia no encontrada")
    return ok(_out(pref))


@router.put("/{key}")
async def put_preference(key: str, body: PreferenceIn, payload: CurrentUser, db: DB):
    """Crea o actualiza una preferencia (idempotente)."""
    if not key or len(key) > 120:
        raise HTTPException(status_code=422, detail="Clave de preferencia no válida")
    pref = await repository.upsert_preference(db, _user_id(payload), key, body.value)
    return ok(_out(pref))


@router.delete("/{key}")
async def remove_preference(key: str, payload: CurrentUser, db: DB):
    deleted = await repository.delete_preference(db, _user_id(payload), key)
    return ok({"deleted": deleted})
