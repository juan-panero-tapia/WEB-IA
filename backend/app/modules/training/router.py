from fastapi import APIRouter

from app.core.deps import CurrentUser, DB
from app.modules.training import service
from app.shared.schemas import ok

router = APIRouter(prefix="/training", tags=["training"])


@router.get("/history/annual")
async def annual_history(db: DB, payload: CurrentUser):
    """Annual training hours and activity count from WKO4 data (source='wko4')."""
    return ok(await service.get_annual_history(db, int(payload["sub"])))
