"""
Report log repository — thin async helpers for reading/writing ReportLog rows.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.reports.models import ReportLog


async def log_report(
    db: AsyncSession,
    user_id: int,
    generated_by: int,
    report_type: str,
    period_days: int | None = None,
    activity_id: int | None = None,
) -> ReportLog:
    """Insert a new ReportLog row and flush it (does NOT commit)."""
    entry = ReportLog(
        user_id=user_id,
        generated_by=generated_by,
        report_type=report_type,
        period_days=period_days,
        activity_id=activity_id,
    )
    db.add(entry)
    await db.flush()
    return entry


async def list_report_logs(
    db: AsyncSession,
    user_id: int,
    limit: int = 50,
) -> list[ReportLog]:
    """Return the most recent *limit* report log entries for *user_id*."""
    result = await db.execute(
        select(ReportLog)
        .where(ReportLog.user_id == user_id)
        .order_by(ReportLog.generated_at.desc())
        .limit(limit)
    )
    return list(result.scalars().all())
