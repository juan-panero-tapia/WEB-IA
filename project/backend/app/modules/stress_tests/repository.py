from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.stress_tests.models import StressTest, StressTestDataPoint


async def create_test(db: AsyncSession, user_id: int, data: dict) -> StressTest:
    test = StressTest(user_id=user_id, **data)
    db.add(test)
    await db.flush()
    return test


async def bulk_insert_data_points(
    db: AsyncSession, test_id: int, points: list[dict]
) -> None:
    if not points:
        return
    rows = [
        {"test_id": test_id, "elapsed_seconds": p["elapsed_seconds"], "values": p["values"], "seq": i}
        for i, p in enumerate(points)
    ]
    await db.execute(pg_insert(StressTestDataPoint), rows)


async def list_tests(
    db: AsyncSession, user_id: int, page: int, per_page: int
) -> tuple[list[dict], int]:
    count_q = select(func.count(StressTest.id)).where(StressTest.user_id == user_id)
    total = await db.scalar(count_q)

    data_q = (
        select(
            StressTest,
            select(func.count(StressTestDataPoint.id))
            .where(StressTestDataPoint.test_id == StressTest.id)
            .correlate(StressTest)
            .scalar_subquery()
            .label("point_count"),
        )
        .where(StressTest.user_id == user_id)
        .order_by(StressTest.date.desc(), StressTest.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )

    rows = (await db.execute(data_q)).all()
    result = []
    for test, point_count in rows:
        result.append({"test": test, "point_count": point_count or 0})
    return result, total or 0


async def get_test_with_point_count(db: AsyncSession, test_id: int) -> dict | None:
    q = select(
        StressTest,
        select(func.count(StressTestDataPoint.id))
        .where(StressTestDataPoint.test_id == StressTest.id)
        .correlate(StressTest)
        .scalar_subquery()
        .label("point_count"),
    ).where(StressTest.id == test_id)

    row = (await db.execute(q)).first()
    if not row:
        return None
    test, point_count = row
    return {"test": test, "point_count": point_count or 0}


async def get_data_points(db: AsyncSession, test_id: int) -> list[StressTestDataPoint]:
    q = (
        select(StressTestDataPoint)
        .where(StressTestDataPoint.test_id == test_id)
        .order_by(StressTestDataPoint.seq)
    )
    return list((await db.execute(q)).scalars().all())


async def update_test(db: AsyncSession, test: StressTest, data: dict) -> StressTest:
    for k, v in data.items():
        setattr(test, k, v)
    await db.commit()
    await db.refresh(test)
    return test


async def save_analysis_results(
    db: AsyncSession, test: StressTest, results: dict
) -> StressTest:
    from sqlalchemy.orm.attributes import flag_modified
    test.analysis_results = results
    flag_modified(test, "analysis_results")
    await db.commit()
    await db.refresh(test)
    return test


async def delete_test(db: AsyncSession, test: StressTest) -> None:
    await db.delete(test)
    await db.commit()
