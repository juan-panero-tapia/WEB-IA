"""Fechas en la zona horaria de la plataforma (Europe/Madrid por defecto)."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.core.config import settings


def local_tz() -> ZoneInfo:
    return ZoneInfo(settings.PLATFORM_TIMEZONE)


def local_now() -> datetime:
    return datetime.now(local_tz())


def local_today() -> date:
    return local_now().date()


def local_yesterday() -> date:
    from datetime import timedelta

    return local_today() - timedelta(days=1)
