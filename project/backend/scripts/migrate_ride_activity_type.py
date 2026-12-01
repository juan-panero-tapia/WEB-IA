"""
Normalize legacy activity_type='Ride' records to 'cycling'.

Why:
- Older Intervals.icu imports stored activity_type as "Ride".
- Weekly sport aggregation classifies cycling by normalized activity_type values.
- Existing rows with "Ride" can therefore appear under "Otros" until migrated.

Usage:
    python scripts/migrate_ride_activity_type.py
    python scripts/migrate_ride_activity_type.py --apply
    python scripts/migrate_ride_activity_type.py --apply --user-id 123

Default mode is dry-run. Use --apply to persist changes.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys

from sqlalchemy import text

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import AsyncSessionLocal


async def _count_matches(db, user_id: int | None) -> int:
    where = "WHERE LOWER(COALESCE(activity_type, '')) = 'ride'"
    params: dict[str, int] = {}
    if user_id is not None:
        where += " AND user_id = :user_id"
        params["user_id"] = user_id
    result = await db.execute(text(f"SELECT COUNT(*) FROM activity_records {where}"), params)
    return int(result.scalar() or 0)


async def _sample_breakdown(db, user_id: int | None) -> list[tuple[int, str, int]]:
    where = "WHERE LOWER(COALESCE(activity_type, '')) = 'ride'"
    params: dict[str, int] = {}
    if user_id is not None:
        where += " AND user_id = :user_id"
        params["user_id"] = user_id
    result = await db.execute(
        text(
            f"""
            SELECT user_id, source, COUNT(*) AS total
            FROM activity_records
            {where}
            GROUP BY user_id, source
            ORDER BY user_id ASC, source ASC
            """
        ),
        params,
    )
    return [(int(r.user_id), str(r.source), int(r.total)) for r in result]


async def _apply_update(db, user_id: int | None) -> int:
    where = "WHERE LOWER(COALESCE(activity_type, '')) = 'ride'"
    params: dict[str, int] = {}
    if user_id is not None:
        where += " AND user_id = :user_id"
        params["user_id"] = user_id
    result = await db.execute(
        text(
            f"""
            UPDATE activity_records
            SET activity_type = 'cycling'
            {where}
            """
        ),
        params,
    )
    await db.commit()
    return int(result.rowcount or 0)


async def main() -> None:
    parser = argparse.ArgumentParser(description="Normalize legacy Ride activity types to cycling")
    parser.add_argument("--apply", action="store_true", help="Persist changes instead of dry-run")
    parser.add_argument("--user-id", type=int, default=None, help="Limit migration to a single user")
    args = parser.parse_args()

    async with AsyncSessionLocal() as db:
        total = await _count_matches(db, args.user_id)
        scope = f"user_id={args.user_id}" if args.user_id is not None else "all users"

        print("\n-- Ride -> cycling migration --\n")
        print(f"Scope: {scope}")
        print(f"Matching records: {total}")

        if total == 0:
            print("Nothing to migrate.\n")
            return

        breakdown = await _sample_breakdown(db, args.user_id)
        print("\nBreakdown by user/source:")
        for user_id, source, count in breakdown:
            print(f"  - user_id={user_id} source={source}: {count}")

        if not args.apply:
            print("\nDry run only. Re-run with --apply to persist changes.\n")
            return

        updated = await _apply_update(db, args.user_id)
        print(f"\nUpdated records: {updated}\n")


if __name__ == "__main__":
    asyncio.run(main())
