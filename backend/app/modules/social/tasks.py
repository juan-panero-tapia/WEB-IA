"""Tarea Celery beat: publicar las publicaciones programadas vencidas."""

from __future__ import annotations

import asyncio
import logging

import app.modules.auth.models  # noqa: F401 — registra 'users' antes de resolver FKs
import app.modules.social.models  # noqa: F401

from app.celery_app import celery_app
from app.core.database import AsyncSessionLocal, engine
from app.modules.social import service

logger = logging.getLogger(__name__)


async def _run() -> dict:
    await engine.dispose()
    async with AsyncSessionLocal() as db:
        result = await service.publish_due_posts(db)
    logger.info(
        "social: lote de publicaciones — revisadas=%s publicadas=%s fallidas=%s",
        result["checked"],
        len(result["published"]),
        len(result["failed"]),
    )
    return result


@celery_app.task(name="social.publish_due_posts")
def publish_due_posts_task() -> dict:
    return asyncio.run(_run())
