from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.athlete_documents.models import AthleteDocument


async def list_documents(
    db: AsyncSession,
    user_id: int,
    search: str | None = None,
    category: str | None = None,
) -> list[AthleteDocument]:
    stmt = select(AthleteDocument).where(AthleteDocument.user_id == user_id)
    if category:
        stmt = stmt.where(AthleteDocument.category == category)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(
            or_(AthleteDocument.title.ilike(like), AthleteDocument.category.ilike(like))
        )
    stmt = stmt.order_by(
        AthleteDocument.category.asc(),
        AthleteDocument.sort_order.asc(),
        AthleteDocument.title.asc(),
    )
    return list((await db.execute(stmt)).scalars().all())


async def get_document(db: AsyncSession, doc_id: int) -> AthleteDocument | None:
    return (await db.execute(
        select(AthleteDocument).where(AthleteDocument.id == doc_id)
    )).scalar_one_or_none()


async def get_by_rel_path(db: AsyncSession, rel_path: str) -> AthleteDocument | None:
    return (await db.execute(
        select(AthleteDocument).where(AthleteDocument.rel_path == rel_path)
    )).scalar_one_or_none()


async def list_categories(db: AsyncSession, user_id: int) -> list[str]:
    rows = (await db.execute(
        select(AthleteDocument.category)
        .where(AthleteDocument.user_id == user_id)
        .distinct()
        .order_by(AthleteDocument.category.asc())
    )).scalars().all()
    return list(rows)


async def max_sort_order(db: AsyncSession, user_id: int, category: str) -> int:
    value = (await db.execute(
        select(func.max(AthleteDocument.sort_order)).where(
            AthleteDocument.user_id == user_id,
            AthleteDocument.category == category,
        )
    )).scalar_one_or_none()
    return int(value or 0)
