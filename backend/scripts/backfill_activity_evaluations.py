"""Backfill cached activity evaluations for every athlete.

Run once after applying migration 0033:

    python -m scripts.backfill_activity_evaluations

The script processes each user's activities in chunks so memory stays bounded.
Record notifications are disabled for the historical data (only new records
discovered by a later sync are emailed).
"""

import asyncio
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select, update

from app.core.database import AsyncSessionLocal
from app.modules.auth.models import User
from app.modules.dynamics import service
from app.modules.dynamics.models import ActivityEvaluation
from app.modules.integrations.models import ActivityRecord

CHUNK_SIZE = 200


async def backfill_user(user_id: int) -> None:
    async with AsyncSessionLocal() as db:
        ids = [
            row[0]
            for row in (
                await db.execute(
                    select(ActivityRecord.id)
                    .where(ActivityRecord.user_id == user_id)
                    .order_by(ActivityRecord.date.asc())
                )
            ).all()
        ]
        if not ids:
            return
        for start in range(0, len(ids), CHUNK_SIZE):
            chunk = ids[start : start + CHUNK_SIZE]
            result = await service.refresh_evaluations(
                db, user_id, chunk, recompute=False, notify=False
            )
            print(
                f"  chunk {start + 1}-{start + len(chunk)} / {len(ids)} "
                f"({result['updated']} evaluaciones)"
            )

        # Percentiles/ranks/records need the full discipline in memory; cheap now.
        for discipline in ("cycling", "running", "walking", "swimming", "other"):
            count = await service.recompute_discipline(db, user_id, discipline)
            if count:
                print(f"  -> {discipline}: {count} evaluaciones relativizadas")

        # Historical records are already part of the athlete's history: mark them
        # as notified so the next sync only emails genuinely new records.
        await db.execute(
            update(ActivityEvaluation)
            .where(
                ActivityEvaluation.user_id == user_id,
                ActivityEvaluation.has_records.is_(True),
                ActivityEvaluation.notified_at.is_(None),
            )
            .values(notified_at=datetime.now(timezone.utc))
        )
        await db.commit()


async def main() -> None:
    async with AsyncSessionLocal() as db:
        users = (await db.execute(select(User))).scalars().all()

    print(f"\n── Backfilling activity evaluations for {len(users)} users ──\n")
    for user in users:
        print(f"User {user.email} (id={user.id})")
        try:
            await backfill_user(user.id)
        except Exception as exc:  # pragma: no cover - CLI helper
            print(f"  -> Error: {exc}")
    print("\nDone!\n")


if __name__ == "__main__":
    asyncio.run(main())
