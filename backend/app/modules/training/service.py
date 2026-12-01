from sqlalchemy import select, func, extract, cast, Float

from app.modules.integrations.models import ActivityRecord


async def get_annual_history(db, user_id: int) -> list[dict]:
    """Aggregate training hours and activity count per year from WKO4 data."""
    result = await db.execute(
        select(
            extract("year", ActivityRecord.date).label("year"),
            func.sum(ActivityRecord.moving_time_seconds).label("total_seconds"),
            func.count(ActivityRecord.id).label("activities"),
        )
        .where(
            ActivityRecord.user_id == user_id,
            ActivityRecord.sources.op("@>")('["wko4"]'),
        )
        .group_by(extract("year", ActivityRecord.date))
        .order_by(extract("year", ActivityRecord.date))
    )
    rows = result.all()
    return [
        {
            "year": int(row.year),
            "hours": round(float(row.total_seconds) / 3600.0, 1) if row.total_seconds else 0.0,
            "activities": int(row.activities),
        }
        for row in rows
    ]
