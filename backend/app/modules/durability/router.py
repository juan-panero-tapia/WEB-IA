from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.deps import CurrentUser, DB
from app.modules.durability import service
from app.modules.durability.schemas import DurabilityRequest
from app.shared.schemas import ok

ALLOWED_USER_IDS = {8, 91}

router = APIRouter(prefix="/durability", tags=["durability"])


def require_access(payload: CurrentUser) -> dict:
    if int(payload["sub"]) not in ALLOWED_USER_IDS:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sección privada")
    return payload


@router.get("/access")
async def access(payload: CurrentUser):
    return ok({"allowed": int(payload["sub"]) in ALLOWED_USER_IDS, "user_id": int(payload["sub"])})


@router.get("/activities")
async def activities(
    payload: Annotated[dict, Depends(require_access)],
    db: DB,
    user_id: Annotated[int | None, Query(ge=1)] = None,
):
    target = user_id or int(payload["sub"])
    if target != int(payload["sub"]) and int(payload["sub"]) != 8:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sin permiso")
    return ok([a.model_dump() for a in await service.list_activities(db, target)])


@router.post("/analyze")
async def analyze(
    payload: Annotated[dict, Depends(require_access)],
    db: DB,
    body: DurabilityRequest,
):
    target = body.user_id or int(payload["sub"])
    if target != int(payload["sub"]) and int(payload["sub"]) != 8:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sin permiso")
    result = await service.analyze(
        db,
        target,
        body.activity_id,
        body.block_seconds,
        body.warmup_s,
        body.cooldown_s,
        body.split_s,
        body.window_a,
        body.window_b,
    )
    return ok(result.model_dump())
