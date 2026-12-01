"""Debug helper: call trigger_sync directly and print the real error."""
from __future__ import annotations

import asyncio
import traceback

import app.main  # noqa: F401
from app.core.database import AsyncSessionLocal
from app.modules.integrations import service


async def main() -> None:
    async with AsyncSessionLocal() as db:
        try:
            job = await service.trigger_sync(
                db, 42, 8, ["garmin"], bypass_rate_limit=True, lookback_days=7
            )
            print("OK job", job.id, job.status, job.service)
        except Exception:
            traceback.print_exc()


if __name__ == "__main__":
    asyncio.run(main())
