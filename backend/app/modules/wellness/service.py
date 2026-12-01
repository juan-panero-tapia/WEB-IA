from datetime import date

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.wellness import repository
from app.modules.wellness.schemas import WellnessConfigIn


async def get_or_create_config(db: AsyncSession) -> dict:
    config = await repository.get_wellness_config(db)
    if not config:
        return {"id": None, "fields": _default_fields(), "updated_at": None, "updated_by": None}
    return _config_dict(config)


async def update_config(db: AsyncSession, body: WellnessConfigIn, admin_id: int) -> dict:
    fields = [f.model_dump() for f in body.fields]
    config = await repository.upsert_wellness_config(db, fields, admin_id)
    return _config_dict(config)


async def log_weight(
    db: AsyncSession, user_id: int, entry_date: date, weight_kg: float,
    notes: str | None = None, source: str = "manual",
    muscle_mass_kg: float | None = None,
    water_percentage: float | None = None,
    bone_mass_kg: float | None = None,
    body_fat_percentage: float | None = None,
    visceral_fat: float | None = None,
    bmi: float | None = None,
) -> dict:
    entry = await repository.upsert_weight_entry(
        db, user_id, entry_date, weight_kg, source, notes,
        muscle_mass_kg=muscle_mass_kg,
        water_percentage=water_percentage,
        bone_mass_kg=bone_mass_kg,
        body_fat_percentage=body_fat_percentage,
        visceral_fat=visceral_fat,
        bmi=bmi,
    )
    return _weight_dict(entry)


async def delete_weight(db: AsyncSession, user_id: int, entry_date: date) -> None:
    deleted = await repository.delete_weight_entry(db, user_id, entry_date)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Weight entry not found")


async def submit_wellness(
    db: AsyncSession, user_id: int, entry_date: date, values: dict, notes: str | None
) -> dict:
    config = await repository.get_wellness_config(db)
    if config:
        active_keys = {f["key"] for f in config.fields if f.get("is_active", True)}
        unknown = set(values.keys()) - active_keys
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown field keys: {', '.join(sorted(unknown))}",
            )
    entry = await repository.upsert_wellness_entry(db, user_id, entry_date, values, notes)
    return _wellness_dict(entry)


async def delete_wellness(db: AsyncSession, user_id: int, entry_date: date) -> None:
    deleted = await repository.delete_wellness_entry(db, user_id, entry_date)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wellness entry not found")


# ── Serialization helpers ──────────────────────────────────────────────────────

def _config_dict(config) -> dict:
    return {
        "id": config.id,
        "fields": config.fields,
        "updated_at": config.updated_at,
        "updated_by": config.updated_by,
    }


def _weight_dict(entry) -> dict:
    return {
        "id": entry.id,
        "date": entry.date,
        "weight_kg": float(entry.weight_kg),
        "source": entry.source,
        "notes": entry.notes,
        "created_at": entry.created_at,
        "muscle_mass_kg": float(entry.muscle_mass_kg) if entry.muscle_mass_kg is not None else None,
        "water_percentage": float(entry.water_percentage) if entry.water_percentage is not None else None,
        "bone_mass_kg": float(entry.bone_mass_kg) if entry.bone_mass_kg is not None else None,
        "body_fat_percentage": float(entry.body_fat_percentage) if entry.body_fat_percentage is not None else None,
        "visceral_fat": float(entry.visceral_fat) if entry.visceral_fat is not None else None,
        "bmi": float(entry.bmi) if entry.bmi is not None else None,
    }


def _wellness_dict(entry) -> dict:
    return {
        "id": entry.id,
        "date": entry.date,
        "values": entry.values,
        "notes": entry.notes,
        "created_at": entry.created_at,
        "updated_at": entry.updated_at,
    }


def _comment_dict(tc, activity_name: str | None) -> dict:
    return {
        "id": tc.id,
        "activity_id": tc.activity_id,
        "activity_name": activity_name,
        "comment": tc.comment,
        "sensation": tc.sensation,
        "created_at": tc.created_at.isoformat(),
    }


def _factor_dict(pf) -> dict:
    return {
        "id": pf.id,
        "date": str(pf.date),
        "title": pf.title,
        "category": pf.category,
        "impact": pf.impact,
        "notes": pf.notes,
        "created_at": pf.created_at.isoformat(),
    }


def _default_fields() -> list[dict]:
    return [
        {"key": "fatigue", "label": "Fatigue", "type": "scale", "min": 1, "max": 10, "order": 1, "is_active": True},
        {"key": "mood", "label": "Mood", "type": "scale", "min": 1, "max": 10, "order": 2, "is_active": True},
        {"key": "sleep_quality", "label": "Sleep Quality", "type": "scale", "min": 1, "max": 10, "order": 3, "is_active": True},
        {"key": "muscle_soreness", "label": "Muscle Soreness", "type": "scale", "min": 1, "max": 10, "order": 4, "is_active": True},
        {"key": "motivation", "label": "Motivation", "type": "scale", "min": 1, "max": 10, "order": 5, "is_active": True},
        {"key": "stress", "label": "Stress", "type": "scale", "min": 1, "max": 10, "order": 6, "is_active": True},
    ]
