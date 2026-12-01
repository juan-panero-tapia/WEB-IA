"""
Wipes ALL data from the development database tables (preserves schema).

Use this to reset the dev environment to a clean slate without having to
rebuild the Docker volumes. Useful when you want to re-run seed_dev.py
from scratch or verify a fresh-start flow.

This script REFUSES to run if ENVIRONMENT != "development" as a safeguard.
Never run this against production.

Usage (inside the backend container):
    python scripts/wipe_dev.py

Usage (locally, with the dev DB running):
    POSTGRES_HOST=localhost python scripts/wipe_dev.py
"""

import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import text

from app.core.config import settings
from app.core.database import AsyncSessionLocal

# Tables in deletion order (respecting FK constraints)
# Add new tables here as they are introduced in future sprints,
# keeping child tables before their parents.
TABLES_IN_ORDER = [
    # Sprint 6
    "stress_test_data_points",
    "stress_tests",
    # Sprint 5 / user survey config
    "user_wellness_config",
    "wellness_entries",
    "weight_entries",
    "wellness_config",
    # Sprint 3
    "user_sync_configs",
    "sync_jobs",
    "sleep_records",
    "wellness_records",
    "activity_records",
    "integration_credentials",
    # Sprint 2
    "user_permissions",
    "athlete_profiles",
    # Sprint 6+
    # "stress_test_stages",
    # "stress_test_metrics",
    # "training_zone_sets",
    # "stress_tests",
    # Sprint 9+
    # "reports",
    # Sprint 11+
    # "academy_articles",
    # "academy_categories",
    # "content_sources",
    # Always last
    "users",
]


async def main() -> None:
    if settings.ENVIRONMENT != "development":
        print(f"\n✗ ENVIRONMENT is '{settings.ENVIRONMENT}'. This script only runs in development. Aborting.\n")
        sys.exit(1)

    print("\n── Dev DB Wipe ────────────────────────────────────────────────\n")
    print("WARNING: This will delete ALL data in the following tables:")
    for t in TABLES_IN_ORDER:
        print(f"  • {t}")

    confirm = input("\nType 'yes' to proceed: ").strip().lower()
    if confirm != "yes":
        print("Aborted.\n")
        sys.exit(0)

    async with AsyncSessionLocal() as db:
        for table in TABLES_IN_ORDER:
            await db.execute(text(f"TRUNCATE TABLE {table} RESTART IDENTITY CASCADE"))
            print(f"  ✓ Truncated {table}")
        await db.commit()

    print("\nDatabase wiped. Run seed_dev.py to repopulate.\n")


if __name__ == "__main__":
    asyncio.run(main())
