from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import AdminUser, CurrentUser, DB
from app.modules.wellness import repository, service
from app.modules.wellness.schemas import (
    PerformanceFactorIn,
    TrainingCommentIn,
    WellnessConfigIn,
    WellnessEntryIn,
    WeightEntryIn,
)
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
# Route order: fixed paths (/weight, /config, /entries, /today)
# must be declared before /{user_id} to avoid path-param conflicts.
router = APIRouter(prefix="/wellness", tags=["wellness"])


# ── Wellness config ────────────────────────────────────────────────────────────

@router.get("/config")
async def get_wellness_config(db: DB, _: CurrentUser):
    return ok(await service.get_or_create_config(db))


@router.put("/config")
async def update_wellness_config(body: WellnessConfigIn, db: DB, payload: AdminUser):
    return ok(await service.update_config(db, body, int(payload["sub"])))


# ── User wellness config (personal override) ──────────────────────────────────

@router.get("/my-config")
async def get_my_survey_config(db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    cfg = await repository.get_user_wellness_config(db, user_id)
    if cfg is None:
        return ok(None)
    return ok({"user_id": cfg.user_id, "fields": cfg.fields, "updated_at": cfg.updated_at})


@router.put("/my-config")
async def update_my_survey_config(body: WellnessConfigIn, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    cfg = await repository.upsert_user_wellness_config(db, user_id, [f.model_dump() for f in body.fields])
    return ok({"user_id": cfg.user_id, "fields": cfg.fields, "updated_at": cfg.updated_at})


@router.delete("/my-config", status_code=204)
async def delete_my_survey_config(db: DB, payload: CurrentUser):
    await repository.delete_user_wellness_config(db, int(payload["sub"]))


# ── Own weight entries ─────────────────────────────────────────────────────────

@router.get("/weight")
async def my_weight(
    db: DB,
    payload: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=365)] = 30,
):
    user_id = int(payload["sub"])
    rows, total = await repository.list_weight_entries(db, user_id, page, per_page)
    return {
        "data": [service._weight_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.post("/weight")
async def log_weight(body: WeightEntryIn, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    return ok(await service.log_weight(
        db, user_id, body.date, body.weight_kg, body.notes,
        muscle_mass_kg=body.muscle_mass_kg,
        water_percentage=body.water_percentage,
        bone_mass_kg=body.bone_mass_kg,
        body_fat_percentage=body.body_fat_percentage,
        visceral_fat=body.visceral_fat,
        bmi=body.bmi,
    ))


@router.delete("/weight/{entry_date}", status_code=204)
async def delete_weight(entry_date: date, db: DB, payload: CurrentUser):
    await service.delete_weight(db, int(payload["sub"]), entry_date)


# ── Own wellness entries ───────────────────────────────────────────────────────

@router.get("/entries/today")
async def today_wellness(db: DB, payload: CurrentUser):
    from datetime import datetime, timezone
    today = datetime.now(timezone.utc).date()
    entry = await repository.get_wellness_entry_by_date(db, int(payload["sub"]), today)
    return ok(service._wellness_dict(entry) if entry else None)


@router.get("/entries")
async def my_wellness_entries(
    db: DB,
    payload: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=365)] = 30,
):
    user_id = int(payload["sub"])
    rows, total = await repository.list_wellness_entries(db, user_id, page, per_page)
    return {
        "data": [service._wellness_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.post("/entries")
async def submit_wellness(body: WellnessEntryIn, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    return ok(await service.submit_wellness(db, user_id, body.date, body.values, body.notes))


@router.delete("/entries/{entry_date}", status_code=204)
async def delete_wellness(entry_date: date, db: DB, payload: CurrentUser):
    await service.delete_wellness(db, int(payload["sub"]), entry_date)


# ── Own training comments ─────────────────────────────────────────────────────

@router.get("/training-comments")
async def my_training_comments(
    db: DB, payload: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=50)] = 10,
):
    user_id = int(payload["sub"])
    pairs, total = await repository.list_training_comments(db, user_id, page, per_page)
    return {
        "data": [service._comment_dict(tc, name) for tc, name in pairs],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.post("/training-comments")
async def create_training_comment(body: TrainingCommentIn, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    tc = await repository.create_training_comment(
        db, user_id, body.activity_id, body.comment, body.sensation
    )
    pairs, _ = await repository.list_training_comments(db, user_id, 1, 1)
    name = pairs[0][1] if pairs and pairs[0][0].id == tc.id else None
    return ok(service._comment_dict(tc, name))


@router.delete("/training-comments/{comment_id}", status_code=204)
async def delete_training_comment(comment_id: int, db: DB, payload: CurrentUser):
    from fastapi import HTTPException, status as http_status
    deleted = await repository.delete_training_comment(db, comment_id, int(payload["sub"]))
    if not deleted:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "Comment not found")


# ── Own performance factors ────────────────────────────────────────────────────

@router.get("/performance-factors")
async def my_performance_factors(
    db: DB, payload: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=50)] = 10,
):
    user_id = int(payload["sub"])
    rows, total = await repository.list_performance_factors(db, user_id, page, per_page)
    return {
        "data": [service._factor_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.post("/performance-factors")
async def create_performance_factor(body: PerformanceFactorIn, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    pf = await repository.create_performance_factor(
        db, user_id, body.date, body.title, body.category, body.impact, body.notes
    )
    return ok(service._factor_dict(pf))


@router.delete("/performance-factors/{factor_id}", status_code=204)
async def delete_performance_factor(factor_id: int, db: DB, payload: CurrentUser):
    from fastapi import HTTPException, status as http_status
    deleted = await repository.delete_performance_factor(db, factor_id, int(payload["sub"]))
    if not deleted:
        raise HTTPException(http_status.HTTP_404_NOT_FOUND, "Factor not found")


# ── Admin: per-athlete views ───────────────────────────────────────────────────

@router.get("/{user_id}/weight")
async def admin_weight(
    user_id: int,
    db: DB,
    _: AdminUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=365)] = 30,
):
    rows, total = await repository.list_weight_entries(db, user_id, page, per_page)
    return {
        "data": [service._weight_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.get("/{user_id}/entries")
async def admin_wellness(
    user_id: int,
    db: DB,
    _: AdminUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=365)] = 30,
):
    rows, total = await repository.list_wellness_entries(db, user_id, page, per_page)
    return {
        "data": [service._wellness_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.get("/{user_id}/training-comments")
async def admin_training_comments(
    user_id: int, db: DB, _: AdminUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=50)] = 10,
):
    pairs, total = await repository.list_training_comments(db, user_id, page, per_page)
    return {
        "data": [service._comment_dict(tc, name) for tc, name in pairs],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.get("/{user_id}/performance-factors")
async def admin_performance_factors(
    user_id: int, db: DB, _: AdminUser,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=50)] = 10,
):
    rows, total = await repository.list_performance_factors(db, user_id, page, per_page)
    return {
        "data": [service._factor_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }
