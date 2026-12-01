"""
Celery tasks for async sync execution.

Pattern: create SyncJob record before dispatching → task looks up job by ID → updates status.
Uses asyncio.run() to run async DB operations inside the sync Celery worker.
"""
import asyncio

import app.modules.auth.models  # noqa: F401 — ensures 'users' table is registered before FK resolution
import app.modules.athletes.models  # noqa: F401
import app.modules.form.models  # noqa: F401
import app.modules.sleep.models  # noqa: F401
import app.modules.wellness.models  # noqa: F401
from app.celery_app import celery_app
from app.core.database import AsyncSessionLocal
from app.modules.integrations import repository, service


SYNC_TIMEOUT_SECONDS = 45 * 60  # 45 minutes


@celery_app.task(name="integrations.sync_athlete", bind=True, max_retries=0)
def sync_athlete_task(self, job_id: int, user_id: int, services: list[str], lookback_days: int | None = None) -> dict:
    try:
        return asyncio.run(
            asyncio.wait_for(_do_sync(job_id, user_id, services, lookback_days), timeout=SYNC_TIMEOUT_SECONDS)
        )
    except asyncio.TimeoutError:
        asyncio.run(_fail_job(job_id, f"Task exceeded {SYNC_TIMEOUT_SECONDS // 60}-minute timeout"))
        return {"status": "failed", "records_synced": 0}


async def _fail_job(job_id: int, message: str) -> None:
    from app.core.database import engine
    await engine.dispose()
    async with AsyncSessionLocal() as db:
        await repository.update_job_status(db, job_id, "failed", error_message=message)


async def _do_sync(job_id: int, user_id: int, services: list[str], lookback_days: int | None = None) -> dict:
    from app.core.database import engine
    await engine.dispose()

    async with AsyncSessionLocal() as db:
        await repository.update_job_status(db, job_id, "running")

    total = 0
    errors: list[str] = []

    for svc in services:
        async with AsyncSessionLocal() as db:
            try:
                if svc == "intervals_icu":
                    count = await service.sync_intervals(db, user_id, lookback_days=lookback_days)
                elif svc == "garmin":
                    count = await service.sync_garmin(db, user_id, lookback_days=lookback_days)
                else:
                    count = 0
                total += count
            except Exception as exc:
                errors.append(f"{svc}: {exc}")

    # Deduplicate after all services have synced
    async with AsyncSessionLocal() as db:
        try:
            await repository.run_dedup_for_user(db, user_id)
        except Exception as exc:
            errors.append(f"dedup: {exc}")

    # Refresh relative evaluations and send record notifications.
    async with AsyncSessionLocal() as db:
        try:
            from app.modules.dynamics import service as dynamics_service

            await dynamics_service.refresh_pending_evaluations(db, user_id)
        except Exception as exc:
            errors.append(f"evaluations: {exc}")

    async with AsyncSessionLocal() as db:
        if errors and total == 0:
            await repository.update_job_status(
                db, job_id, "failed",
                records_synced=0,
                error_message="; ".join(errors),
            )
        else:
            error_msg = "; ".join(errors) if errors else None
            await repository.update_job_status(
                db, job_id, "completed",
                records_synced=total,
                error_message=error_msg,
            )

    return {"status": "completed" if not (errors and total == 0) else "failed", "records_synced": total}
