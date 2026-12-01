"""Fetch Garmin activities for one user directly (no HTTP timeout, no Celery).

Usage (inside the backend container):
    python scripts/sync_garmin_activities.py --user 42 --days 180
    python scripts/sync_garmin_activities.py --user 42 --days 180 --dry-run
"""
from __future__ import annotations

import argparse
import asyncio
from collections import Counter
from datetime import date, timedelta

from sqlalchemy import select

import app.main  # noqa: F401  (registra todos los modelos/routers)
from app.core.database import AsyncSessionLocal
from app.modules.integrations import crypto
from app.modules.integrations import garmin as garmin_client
from app.modules.integrations import repository


async def run(user_id: int, days: int, dry_run: bool) -> None:
    async with AsyncSessionLocal() as db:
        cred = await repository.get_credential(db, user_id, "garmin")
        if not cred or not cred.is_configured:
            print("Garmin no configurado para este usuario.")
            return

        data = crypto.decrypt(cred.encrypted_data)
        api, updated = garmin_client.login(data)
        await repository.update_credential_verification(
            db,
            user_id,
            "garmin",
            status=cred.verification_status,
            message=cred.verification_message,
            encrypted_data=crypto.encrypt(updated),
        )

        end = date.today()
        start = end - timedelta(days=days)
        print(f"Descargando actividades Garmin {start} -> {end} ...")
        activities = garmin_client.fetch_activities(api, start, end)
        print(f"Actividades recibidas: {len(activities)}")
        print("Por tipo:", dict(Counter(a["activity_type"] for a in activities)))

        if dry_run:
            for a in sorted(activities, key=lambda x: x["date"], reverse=True)[:25]:
                print(f"  {a['date']}  {a['activity_type']:20s} {a['name']}")
            return

        count = 0
        for act in activities:
            await repository.upsert_activity(db, user_id, "garmin", act)
            count += 1
        await db.commit()
        print(f"Guardadas/actualizadas: {count}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--user", type=int, required=True)
    parser.add_argument("--days", type=int, default=180)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    asyncio.run(run(args.user, args.days, args.dry_run))


if __name__ == "__main__":
    main()
