from celery import Celery

from app.core.config import settings

celery_app = Celery(
    "cycling_platform",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["app.modules.integrations.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
)
