from fastapi import APIRouter

from app.core.deps import AdminUser, CoachUser, DB
from app.modules.coaches import service
from app.modules.coaches.schemas import CoachAthletesUpdate, CoachCreate
from app.shared.schemas import ok

# /me must stay declared before /{coach_id} to avoid routing conflicts.
router = APIRouter(prefix="/coaches", tags=["coaches"])


@router.get("/me/athletes")
async def my_athletes(payload: CoachUser, db: DB):
    athletes = await service.list_athletes_for_coach(db, int(payload["sub"]))
    return {"data": [a.model_dump() for a in athletes], "meta": {"total": len(athletes)}, "error": None}


@router.get("")
async def list_coaches(_: AdminUser, db: DB):
    coaches = await service.list_coaches(db)
    return {"data": [c.model_dump() for c in coaches], "meta": {"total": len(coaches)}, "error": None}


@router.post("", status_code=201)
async def create_coach(body: CoachCreate, _: AdminUser, db: DB):
    coach = await service.create_coach(db, body)
    return ok(coach.model_dump())


@router.get("/{coach_id}/athletes")
async def coach_athletes(coach_id: int, _: AdminUser, db: DB):
    athletes = await service.list_athletes_for_coach(db, coach_id)
    return {"data": [a.model_dump() for a in athletes], "meta": {"total": len(athletes)}, "error": None}


@router.put("/{coach_id}/athletes")
async def set_coach_athletes(coach_id: int, body: CoachAthletesUpdate, _: AdminUser, db: DB):
    athletes = await service.set_athletes_for_coach(db, coach_id, body.athlete_ids)
    return {"data": [a.model_dump() for a in athletes], "meta": {"total": len(athletes)}, "error": None}
