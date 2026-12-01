"""
AI Chat data access — read-only functions to retrieve user data for the AI agent.

All functions return JSON-serializable dicts/lists.
Each function is scoped to a specific user_id for security.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import or_, select, func as sqla_func
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.academy.models import AcademyCategory, AcademyWebLink
from app.modules.athletes.models import AthleteProfile
from app.modules.form.models import FormRecord
from app.modules.integrations.models import ActivityRecord
from app.modules.sleep.models import SleepRecord
from app.modules.stress_tests.models import StressTest
from app.modules.wellness.models import (
    PerformanceFactor,
    TrainingComment,
    WeightEntry,
)


def _date_from(days: int) -> date:
    return (datetime.now(timezone.utc) - timedelta(days=days)).date()


def _ser_date(d: date | datetime | None) -> str | None:
    if d is None:
        return None
    if isinstance(d, datetime):
        return d.isoformat()
    return d.isoformat()


def _ser_float(v) -> float | None:
    if v is None:
        return None
    return round(float(v), 2)


# ── Athlete profile ────────────────────────────────────────────────────────────

async def get_athlete_profile(db: AsyncSession, user_id: int) -> dict:
    profile = await db.scalar(
        select(AthleteProfile).where(AthleteProfile.user_id == user_id)
    )
    if not profile:
        return {"user_id": user_id, "name": f"Usuario #{user_id}"}

    # Get latest weight
    weight_row = await db.scalar(
        select(WeightEntry)
        .where(WeightEntry.user_id == user_id)
        .order_by(WeightEntry.date.desc())
        .limit(1)
    )

    return {
        "user_id": user_id,
        "first_name": profile.first_name,
        "last_name": profile.last_name,
        "birth_date": _ser_date(profile.birth_date),
        "bio": profile.bio,
        "ftp_watts": profile.ftp_watts,
        "latest_weight_kg": _ser_float(weight_row.weight_kg) if weight_row else None,
        "latest_body_fat_pct": _ser_float(weight_row.body_fat_percentage) if weight_row else None,
    }


# ── Activities ─────────────────────────────────────────────────────────────────

async def get_activities(
    db: AsyncSession,
    user_id: int,
    days: int = 90,
    min_duration_hours: float | None = None,
    activity_type: str | None = None,
    limit: int = 50,
) -> list[dict]:
    since = _date_from(days)
    q = select(ActivityRecord).where(
        ActivityRecord.user_id == user_id,
        ActivityRecord.date >= since,
    )
    if min_duration_hours is not None:
        min_secs = int(min_duration_hours * 3600)
        q = q.where(ActivityRecord.moving_time_seconds >= min_secs)
    if activity_type:
        q = q.where(ActivityRecord.activity_type.ilike(f"%{activity_type}%"))
    q = q.order_by(ActivityRecord.date.desc()).limit(limit)

    result = await db.execute(q)
    activities = result.scalars().all()

    return [
        {
            "id": a.id,
            "date": _ser_date(a.date),
            "name": a.name,
            "activity_type": a.activity_type,
            "moving_time_seconds": a.moving_time_seconds,
            "moving_time_hours": round(a.moving_time_seconds / 3600, 2) if a.moving_time_seconds else None,
            "distance_km": round(float(a.distance_meters) / 1000, 1) if a.distance_meters else None,
            "avg_power_watts": _ser_float(a.avg_power_watts),
            "normalized_power_watts": _ser_float(a.normalized_power_watts),
            "avg_heart_rate": _ser_float(a.avg_heart_rate),
            "training_load_tss": _ser_float(a.training_load),
            "intensity_factor": _ser_float(a.intensity_factor),
            "efficiency_factor": _ser_float(a.efficiency_factor),
            "kilojoules": _ser_float(a.kilojoules),
        }
        for a in activities
    ]


# ── Fitness / Form (PMC) ──────────────────────────────────────────────────────

async def get_fitness_data(
    db: AsyncSession, user_id: int, days: int = 90
) -> list[dict]:
    since = _date_from(days)
    result = await db.execute(
        select(FormRecord)
        .where(FormRecord.user_id == user_id, FormRecord.date >= since)
        .order_by(FormRecord.date.asc())
    )
    records = result.scalars().all()
    return [
        {
            "date": _ser_date(r.date),
            "ctl": _ser_float(r.ctl),
            "atl": _ser_float(r.atl),
            "tsb": _ser_float(r.tsb),
            "hrv": _ser_float(r.hrv),
            "resting_hr": r.resting_hr,
        }
        for r in records
    ]


# ── Sleep ──────────────────────────────────────────────────────────────────────

async def get_sleep_data(
    db: AsyncSession, user_id: int, days: int = 30
) -> list[dict]:
    since = _date_from(days)
    result = await db.execute(
        select(SleepRecord)
        .where(SleepRecord.user_id == user_id, SleepRecord.date >= since)
        .order_by(SleepRecord.date.asc())
    )
    records = result.scalars().all()
    return [
        {
            "date": _ser_date(r.date),
            "total_sleep_hours": round(r.total_sleep_seconds / 3600, 2) if r.total_sleep_seconds else None,
            "deep_sleep_hours": round(r.deep_sleep_seconds / 3600, 2) if r.deep_sleep_seconds else None,
            "rem_sleep_hours": round(r.rem_sleep_seconds / 3600, 2) if r.rem_sleep_seconds else None,
            "light_sleep_hours": round(r.light_sleep_seconds / 3600, 2) if r.light_sleep_seconds else None,
            "sleep_score": r.sleep_score,
            "avg_spo2": _ser_float(r.avg_spo2),
            "avg_heart_rate": r.avg_heart_rate,
        }
        for r in records
    ]


# ── Weight ─────────────────────────────────────────────────────────────────────

async def get_weight_history(
    db: AsyncSession, user_id: int, days: int = 90
) -> list[dict]:
    since = _date_from(days)
    result = await db.execute(
        select(WeightEntry)
        .where(WeightEntry.user_id == user_id, WeightEntry.date >= since)
        .order_by(WeightEntry.date.asc())
    )
    records = result.scalars().all()
    return [
        {
            "date": _ser_date(r.date),
            "weight_kg": _ser_float(r.weight_kg),
            "body_fat_pct": _ser_float(r.body_fat_percentage),
            "muscle_mass_kg": _ser_float(r.muscle_mass_kg),
            "bmi": _ser_float(r.bmi),
        }
        for r in records
    ]


# ── Wellness (comments + factors) ─────────────────────────────────────────────

async def get_wellness_data(
    db: AsyncSession, user_id: int, days: int = 30
) -> dict:
    since = _date_from(days)

    # Training comments
    comments_result = await db.execute(
        select(TrainingComment)
        .where(TrainingComment.user_id == user_id, TrainingComment.created_at >= datetime.combine(since, datetime.min.time(), tzinfo=timezone.utc))
        .order_by(TrainingComment.created_at.desc())
        .limit(30)
    )
    comments = comments_result.scalars().all()

    # Performance factors
    factors_result = await db.execute(
        select(PerformanceFactor)
        .where(PerformanceFactor.user_id == user_id, PerformanceFactor.date >= since)
        .order_by(PerformanceFactor.date.desc())
        .limit(30)
    )
    factors = factors_result.scalars().all()

    return {
        "training_comments": [
            {
                "date": _ser_date(c.created_at),
                "sensation": c.sensation,
                "comment": c.comment[:200],
            }
            for c in comments
        ],
        "performance_factors": [
            {
                "date": _ser_date(f.date),
                "title": f.title,
                "category": f.category,
                "impact": f.impact,
                "notes": (f.notes or "")[:200],
            }
            for f in factors
        ],
    }


# ── Stress tests ──────────────────────────────────────────────────────────────

async def get_stress_tests(
    db: AsyncSession, user_id: int, limit: int = 10
) -> list[dict]:
    try:
        result = await db.execute(
            select(StressTest)
            .where(StressTest.user_id == user_id)
            .order_by(StressTest.date.desc())
            .limit(limit)
        )
        tests = result.scalars().all()
        return [
            {
                "id": t.id,
                "name": t.name,
                "test_date": _ser_date(t.date),
                "test_type": t.test_type,
                "notes": (t.notes or "")[:200],
                "analysis_summary": t.analysis_results.get("summary") if t.analysis_results else None,
            }
            for t in tests
        ]
    except Exception:
        return []


async def search_academy_resources(
    db: AsyncSession,
    query: str | None = None,
    limit: int = 5,
    include_drafts: bool = False,
) -> list[dict]:
    safe_limit = max(1, min(limit, 8))
    q = select(AcademyWebLink).where(AcademyWebLink.read_status == "ready")
    if not include_drafts:
        q = q.where(AcademyWebLink.status == "published")

    clean_query = (query or "").strip()
    if clean_query:
        like = f"%{clean_query}%"
        q = q.where(
            or_(
                AcademyWebLink.title.ilike(like),
                AcademyWebLink.url.ilike(like),
                AcademyWebLink.notes.ilike(like),
                AcademyWebLink.fetched_title.ilike(like),
                AcademyWebLink.content_text.ilike(like),
            )
        )

    result = await db.execute(
        q.order_by(AcademyWebLink.read_at.desc().nullslast(), AcademyWebLink.updated_at.desc())
        .limit(safe_limit)
    )
    rows = result.scalars().all()

    category_ids = sorted({row.category_id for row in rows if row.category_id is not None})
    category_names: dict[int, str] = {}
    if category_ids:
        categories_result = await db.execute(
            select(AcademyCategory).where(AcademyCategory.id.in_(category_ids))
        )
        category_names = {cat.id: cat.name for cat in categories_result.scalars().all()}

    items = []
    for row in rows:
        content = (row.content_text or "").strip()
        preview = content[:1400].rsplit(" ", 1)[0].strip() if len(content) > 1400 else content
        items.append(
            {
                "id": row.id,
                "title": row.title,
                "url": row.url,
                "category": category_names.get(row.category_id) if row.category_id else None,
                "notes": row.notes,
                "fetched_title": row.fetched_title,
                "content_excerpt": preview or None,
                "read_at": _ser_date(row.read_at),
            }
        )
    return items


# ── Summary for context ───────────────────────────────────────────────────────

async def get_user_summary(db: AsyncSession, user_id: int) -> dict:
    """Quick summary of available data for the system prompt context."""
    profile = await get_athlete_profile(db, user_id)

    # Count activities
    act_count = await db.scalar(
        select(sqla_func.count(ActivityRecord.id)).where(
            ActivityRecord.user_id == user_id
        )
    )

    # Latest form record
    latest_form = await db.scalar(
        select(FormRecord)
        .where(FormRecord.user_id == user_id)
        .order_by(FormRecord.date.desc())
        .limit(1)
    )

    # Sleep records count
    sleep_count = await db.scalar(
        select(sqla_func.count(SleepRecord.id)).where(
            SleepRecord.user_id == user_id
        )
    )

    academy_ready = await db.scalar(
        select(sqla_func.count(AcademyWebLink.id)).where(
            AcademyWebLink.status == "published",
            AcademyWebLink.read_status == "ready",
        )
    )

    return {
        "profile": profile,
        "total_activities": act_count or 0,
        "total_sleep_records": sleep_count or 0,
        "academy_web_resources_ready": academy_ready or 0,
        "latest_fitness": {
            "date": _ser_date(latest_form.date) if latest_form else None,
            "ctl": _ser_float(latest_form.ctl) if latest_form else None,
            "atl": _ser_float(latest_form.atl) if latest_form else None,
            "tsb": _ser_float(latest_form.tsb) if latest_form else None,
        } if latest_form else None,
    }
