from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse

from app.core.config import settings
from app.core.deps import CurrentUser, DB, ensure_athlete_read
from app.modules.trainingpeaks import service
from app.modules.trainingpeaks.schemas import TrainingPeaksSyncIn
from app.shared.schemas import ok

router = APIRouter(prefix="/integrations/trainingpeaks", tags=["trainingpeaks"])


async def _scoped_read(payload: dict, athlete_id: int | None, db) -> int:
    """Propio usuario; admin (y coach asignado) pueden consultar a otro atleta."""
    user_id = int(payload["sub"])
    if athlete_id is None or athlete_id == user_id:
        return user_id
    await ensure_athlete_read(payload, athlete_id, db)
    return athlete_id


async def _scoped_admin(payload: dict, athlete_id: int | None, db) -> int:
    """Escritura de la integración: propia, o de otro atleta solo si es admin."""
    user_id = int(payload["sub"])
    if athlete_id is None or athlete_id == user_id:
        return user_id
    if payload.get("role") != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo un admin puede gestionar otro atleta")
    await ensure_athlete_read(payload, athlete_id, db)
    return athlete_id


@router.get("")
async def status_endpoint(
    payload: CurrentUser,
    db: DB,
    athlete_id: Annotated[int | None, Query()] = None,
):
    user_id = await _scoped_read(payload, athlete_id, db)
    return ok(await service.get_status(db, user_id))


@router.get("/authorize")
async def authorize_endpoint(payload: CurrentUser):
    user_id = int(payload["sub"])
    return ok({"url": service.build_authorize_url(user_id)})


@router.get("/callback")
async def callback_endpoint(
    request: Request,
    db: DB,
    code: Annotated[str | None, Query()] = None,
    state: Annotated[str | None, Query()] = None,
):
    """Callback OAuth. Redirige a la UI o devuelve JSON si Accept: application/json."""
    wants_json = "application/json" in request.headers.get("accept", "").lower()
    target = f"{settings.APP_PUBLIC_URL.rstrip('/')}/integrations"

    if not code or not state:
        if wants_json:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Faltan code o state")
        return RedirectResponse(f"{target}?tp=error")

    try:
        await service.exchange_code(db, code, state)
    except HTTPException:
        if wants_json:
            raise
        return RedirectResponse(f"{target}?tp=error")

    if wants_json:
        return ok({"connected": True})
    return RedirectResponse(f"{target}?tp=ok")


@router.post("/sync")
async def sync_endpoint(
    body: TrainingPeaksSyncIn,
    payload: CurrentUser,
    db: DB,
    athlete_id: Annotated[int | None, Query()] = None,
):
    user_id = await _scoped_admin(payload, athlete_id, db)
    result = await service.sync_workouts(db, user_id, body.days_back, body.days_ahead)
    return ok(result)


@router.get("/calendar")
async def calendar_endpoint(
    payload: CurrentUser,
    db: DB,
    start: Annotated[str, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    end: Annotated[str, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    athlete_id: Annotated[int | None, Query()] = None,
):
    user_id = await _scoped_read(payload, athlete_id, db)
    try:
        start_date = date.fromisoformat(start)
        end_date = date.fromisoformat(end)
    except ValueError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Fechas inválidas")
    if end_date < start_date:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "end debe ser >= start")
    return ok(await service.get_calendar(db, user_id, start_date, end_date))


@router.delete("")
async def disconnect_endpoint(
    payload: CurrentUser,
    db: DB,
    athlete_id: Annotated[int | None, Query()] = None,
):
    user_id = await _scoped_admin(payload, athlete_id, db)
    await service.disconnect(db, user_id)
    return ok({"connected": False})
