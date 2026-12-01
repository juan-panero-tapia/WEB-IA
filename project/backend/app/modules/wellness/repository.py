from datetime import date

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.wellness.models import (
    PerformanceFactor,
    TrainingComment,
    UserWellnessConfig,
    WeightEntry,
    WellnessConfig,
    WellnessEntry,
)


# ── Wellness config ────────────────────────────────────────────────────────────

async def get_wellness_config(db: AsyncSession) -> WellnessConfig | None:
    result = await db.execute(select(WellnessConfig).limit(1))
    return result.scalar_one_or_none()


async def upsert_wellness_config(
    db: AsyncSession, fields: list[dict], updated_by: int
) -> WellnessConfig:
    config = await get_wellness_config(db)
    if config:
        config.fields = fields
        config.updated_by = updated_by
    else:
        config = WellnessConfig(fields=fields, updated_by=updated_by)
        db.add(config)
    await db.commit()
    await db.refresh(config)
    return config


# ── User wellness config ───────────────────────────────────────────────────────

async def get_user_wellness_config(db: AsyncSession, user_id: int) -> UserWellnessConfig | None:
    result = await db.execute(
        select(UserWellnessConfig).where(UserWellnessConfig.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def upsert_user_wellness_config(
    db: AsyncSession, user_id: int, fields: list[dict]
) -> UserWellnessConfig:
    existing = await get_user_wellness_config(db, user_id)
    if existing:
        existing.fields = fields
    else:
        existing = UserWellnessConfig(user_id=user_id, fields=fields)
        db.add(existing)
    await db.commit()
    await db.refresh(existing)
    return existing


async def delete_user_wellness_config(db: AsyncSession, user_id: int) -> bool:
    result = await db.execute(
        delete(UserWellnessConfig).where(UserWellnessConfig.user_id == user_id)
    )
    await db.commit()
    return result.rowcount > 0


# ── Weight entries ─────────────────────────────────────────────────────────────

async def list_weight_entries(
    db: AsyncSession, user_id: int, page: int = 1, per_page: int = 30
) -> tuple[list[WeightEntry], int]:
    base = select(WeightEntry).where(WeightEntry.user_id == user_id).order_by(WeightEntry.date.desc())
    count_q = select(WeightEntry).where(WeightEntry.user_id == user_id)
    total = len((await db.execute(count_q)).all())
    rows = (await db.execute(base.offset((page - 1) * per_page).limit(per_page))).scalars().all()
    return list(rows), total


async def upsert_weight_entry(
    db: AsyncSession, user_id: int, entry_date: date, weight_kg: float,
    source: str = "manual", notes: str | None = None,
    muscle_mass_kg: float | None = None,
    water_percentage: float | None = None,
    bone_mass_kg: float | None = None,
    body_fat_percentage: float | None = None,
    visceral_fat: float | None = None,
    bmi: float | None = None,
) -> WeightEntry:
    values = {
        "user_id": user_id,
        "date": entry_date,
        "weight_kg": weight_kg,
        "source": source,
        "notes": notes,
        "muscle_mass_kg": muscle_mass_kg,
        "water_percentage": water_percentage,
        "bone_mass_kg": bone_mass_kg,
        "body_fat_percentage": body_fat_percentage,
        "visceral_fat": visceral_fat,
        "bmi": bmi,
    }
    stmt_proto = pg_insert(WeightEntry).values(**values)
    set_ = {
        "weight_kg": weight_kg,
        "source": source,
        "notes": notes,
        # Use COALESCE so that a NULL incoming value never overwrites an
        # existing non-NULL value (e.g. intervals.icu sync must not erase
        # body composition data written by Garmin sync).
        "muscle_mass_kg": func.coalesce(stmt_proto.excluded.muscle_mass_kg, WeightEntry.muscle_mass_kg),
        "water_percentage": func.coalesce(stmt_proto.excluded.water_percentage, WeightEntry.water_percentage),
        "bone_mass_kg": func.coalesce(stmt_proto.excluded.bone_mass_kg, WeightEntry.bone_mass_kg),
        "body_fat_percentage": func.coalesce(stmt_proto.excluded.body_fat_percentage, WeightEntry.body_fat_percentage),
        "visceral_fat": func.coalesce(stmt_proto.excluded.visceral_fat, WeightEntry.visceral_fat),
        "bmi": func.coalesce(stmt_proto.excluded.bmi, WeightEntry.bmi),
    }
    stmt = (
        stmt_proto
        .on_conflict_do_update(
            constraint="uq_weight_entries_user_date",
            set_=set_,
        )
        .returning(WeightEntry)
    )
    result = await db.execute(stmt)
    await db.commit()
    return result.scalar_one()


async def delete_weight_entry(db: AsyncSession, user_id: int, entry_date: date) -> bool:
    result = await db.execute(
        delete(WeightEntry).where(
            WeightEntry.user_id == user_id, WeightEntry.date == entry_date
        )
    )
    await db.commit()
    return result.rowcount > 0


# ── Wellness entries ───────────────────────────────────────────────────────────

async def list_wellness_entries(
    db: AsyncSession, user_id: int, page: int = 1, per_page: int = 30
) -> tuple[list[WellnessEntry], int]:
    base = select(WellnessEntry).where(WellnessEntry.user_id == user_id).order_by(WellnessEntry.date.desc())
    total = len((await db.execute(select(WellnessEntry).where(WellnessEntry.user_id == user_id))).all())
    rows = (await db.execute(base.offset((page - 1) * per_page).limit(per_page))).scalars().all()
    return list(rows), total


async def get_wellness_entry_by_date(
    db: AsyncSession, user_id: int, entry_date: date
) -> WellnessEntry | None:
    result = await db.execute(
        select(WellnessEntry).where(
            WellnessEntry.user_id == user_id, WellnessEntry.date == entry_date
        )
    )
    return result.scalar_one_or_none()


async def upsert_wellness_entry(
    db: AsyncSession, user_id: int, entry_date: date, values: dict, notes: str | None
) -> WellnessEntry:
    import sqlalchemy
    stmt = (
        pg_insert(WellnessEntry)
        .values(user_id=user_id, date=entry_date, values=values, notes=notes)
        .on_conflict_do_update(
            constraint="uq_wellness_entries_user_date",
            set_={"values": values, "notes": notes, "updated_at": sqlalchemy.func.now()},
        )
        .returning(WellnessEntry)
    )
    result = await db.execute(stmt)
    await db.commit()
    return result.scalar_one()


async def delete_wellness_entry(db: AsyncSession, user_id: int, entry_date: date) -> bool:
    result = await db.execute(
        delete(WellnessEntry).where(
            WellnessEntry.user_id == user_id, WellnessEntry.date == entry_date
        )
    )
    await db.commit()
    return result.rowcount > 0


# ── Training comments ──────────────────────────────────────────────────────────

async def list_training_comments(
    db: AsyncSession, user_id: int, page: int = 1, per_page: int = 10
) -> tuple[list[tuple], int]:
    from app.modules.integrations.models import ActivityRecord
    total = (await db.execute(
        select(func.count(TrainingComment.id)).where(TrainingComment.user_id == user_id)
    )).scalar_one()
    stmt = (
        select(TrainingComment, ActivityRecord.name.label("activity_name"))
        .outerjoin(ActivityRecord, TrainingComment.activity_id == ActivityRecord.id)
        .where(TrainingComment.user_id == user_id)
        .order_by(TrainingComment.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    rows = (await db.execute(stmt)).all()
    return [(row[0], row[1]) for row in rows], total


async def create_training_comment(
    db: AsyncSession, user_id: int, activity_id: int | None, comment: str, sensation: str
) -> TrainingComment:
    tc = TrainingComment(user_id=user_id, activity_id=activity_id, comment=comment, sensation=sensation)
    db.add(tc)
    await db.commit()
    await db.refresh(tc)
    return tc


async def delete_training_comment(db: AsyncSession, comment_id: int, user_id: int) -> bool:
    result = await db.execute(
        delete(TrainingComment).where(
            TrainingComment.id == comment_id, TrainingComment.user_id == user_id
        )
    )
    await db.commit()
    return result.rowcount > 0


# ── Performance factors ────────────────────────────────────────────────────────

async def list_performance_factors(
    db: AsyncSession, user_id: int, page: int = 1, per_page: int = 10
) -> tuple[list[PerformanceFactor], int]:
    total = (await db.execute(
        select(func.count(PerformanceFactor.id)).where(PerformanceFactor.user_id == user_id)
    )).scalar_one()
    rows = (await db.execute(
        select(PerformanceFactor)
        .where(PerformanceFactor.user_id == user_id)
        .order_by(PerformanceFactor.date.desc(), PerformanceFactor.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )).scalars().all()
    return list(rows), total


async def create_performance_factor(
    db: AsyncSession, user_id: int, entry_date: date, title: str,
    category: str, impact: str, notes: str | None
) -> PerformanceFactor:
    pf = PerformanceFactor(
        user_id=user_id, date=entry_date, title=title,
        category=category, impact=impact, notes=notes,
    )
    db.add(pf)
    await db.commit()
    await db.refresh(pf)
    return pf


async def delete_performance_factor(db: AsyncSession, factor_id: int, user_id: int) -> bool:
    result = await db.execute(
        delete(PerformanceFactor).where(
            PerformanceFactor.id == factor_id, PerformanceFactor.user_id == user_id
        )
    )
    await db.commit()
    return result.rowcount > 0
