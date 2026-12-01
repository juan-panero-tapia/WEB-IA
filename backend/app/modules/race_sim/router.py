from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.core.deps import CurrentUser
from app.modules.race_sim import service
from app.modules.race_sim.schemas import IntervalRequest, PlanRequest
from app.shared.schemas import ok

# Herramienta privada: solo Juan (8) y Pepe (91).
ALLOWED_USER_IDS = {8, 91}

router = APIRouter(prefix="/race-sim", tags=["race-sim"])


def require_access(payload: CurrentUser) -> dict:
    if int(payload["sub"]) not in ALLOWED_USER_IDS:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sección privada")
    return payload


@router.get("/access")
async def access(payload: CurrentUser):
    return ok({"allowed": int(payload["sub"]) in ALLOWED_USER_IDS, "user_id": int(payload["sub"])})


@router.post("/route")
async def upload_route(
    payload: Annotated[dict, Depends(require_access)],
    file: Annotated[UploadFile, File()],
):
    content = await file.read()
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "El archivo supera 25 MB")
    route = service.parse_route(content, file.filename or "")
    return ok(route.model_dump())


@router.post("/plan")
async def plan_race(
    payload: Annotated[dict, Depends(require_access)],
    body: PlanRequest,
):
    result = service.plan(body)
    return ok(result.model_dump())


@router.post("/intervals")
async def interval_session(
    payload: Annotated[dict, Depends(require_access)],
    body: IntervalRequest,
):
    return ok(service.simulate_intervals(body).model_dump())
