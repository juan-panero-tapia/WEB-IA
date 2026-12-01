from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.core.deps import CurrentUser
from app.modules.critical_power import service
from app.modules.critical_power.schemas import FitRequest, TlimRequest
from app.shared.schemas import ok

router = APIRouter(prefix="/critical-power", tags=["critical-power"])


@router.post("/fit")
async def fit_model(payload: CurrentUser, body: FitRequest):
    try:
        result = service.fit(body.trials, model=body.model)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    return ok(result.model_dump())


@router.post("/tlim")
async def time_to_exhaustion(payload: CurrentUser, body: TlimRequest):
    result = service.tlim(body.power_w, body.cp_w, body.w_prime_j, body.p_max_w)
    return ok(result.model_dump())


@router.get("/protocols")
async def protocols(
    payload: CurrentUser,
    weight_kg: Annotated[float | None, Query(gt=0, lt=300)] = None,
):
    data = dict(service.PROTOCOLS)
    data["weight_kg"] = weight_kg
    return ok(data)
