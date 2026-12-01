from celery import Celery
from celery.schedules import crontab

from app.core.config import settings

celery_app = Celery(
    "cycling_platform",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=[
        "app.modules.integrations.tasks",
        "app.modules.ai_chat.tasks",
        "app.modules.social.tasks",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    # Horarios en hora local de la plataforma (Europe/Madrid).
    timezone=settings.PLATFORM_TIMEZONE,
    enable_utc=False,
    beat_schedule={
        "ai-daily-usage-email": {
            "task": "ai_chat.daily_usage_email",
            "schedule": crontab(hour=7, minute=0),
        },
        # Cada 5 minutos: publica las programadas ya vencidas.
        "social-publish-due-posts": {
            "task": "social.publish_due_posts",
            "schedule": 300.0,
        },
    },
)
