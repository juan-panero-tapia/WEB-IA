from sqlalchemy import select, func, extract

from app.modules.integrations.models import ActivityRecord


async def get_annual_history(db, user_id: int) -> list[dict]:
    """Aggregate training hours, distance and activity count per year.

    Sums every completed activity of the athlete. Records already merge the
    Intervals.icu / Garmin / WKO4 sources, so there is no double counting.
    """
    result = await db.execute(
        select(
            extract("year", ActivityRecord.date).label("year"),
            func.sum(func.coalesce(ActivityRecord.moving_time_seconds, 0)).label("total_seconds"),
            func.sum(func.coalesce(ActivityRecord.distance_meters, 0)).label("total_meters"),
            func.sum(func.coalesce(ActivityRecord.training_load, 0)).label("total_tss"),
            func.sum(func.coalesce(ActivityRecord.kilojoules, 0)).label("total_kj"),
            func.count(ActivityRecord.id).label("activities"),
        )
        .where(ActivityRecord.user_id == user_id)
        .group_by(extract("year", ActivityRecord.date))
        .order_by(extract("year", ActivityRecord.date))
    )
    rows = result.all()
    return [
        {
            "year": int(row.year),
            "hours": round(float(row.total_seconds) / 3600.0, 1) if row.total_seconds else 0.0,
            "km": round(float(row.total_meters) / 1000.0, 1) if row.total_meters else 0.0,
            "tss": round(float(row.total_tss), 1) if row.total_tss else 0.0,
            "kj": round(float(row.total_kj), 1) if row.total_kj else 0.0,
            "activities": int(row.activities),
        }
        for row in rows
    ]
