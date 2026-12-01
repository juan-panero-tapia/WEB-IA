from datetime import date, datetime

from pydantic import BaseModel


class SleepPoint(BaseModel):
    date: date
    source: str
    total_sleep_seconds: int | None
    deep_sleep_seconds: int | None
    rem_sleep_seconds: int | None
    light_sleep_seconds: int | None
    awake_count: int | None
    avg_spo2: float | None
    avg_heart_rate: int | None
    avg_respiration: float | None
    sleep_score: int | None
    synced_at: datetime
    hrv: float | None = None
    resting_hr: int | None = None


class SleepSummary(BaseModel):
    """Latest snapshot and 7-day average for sleep duration / quality."""

    date: date | None
    total_hours: float | None
    deep_hours: float | None
    rem_hours: float | None
    light_hours: float | None = None
    sleep_score: int | None
    avg_total_hours_7d: float | None
    avg_score_7d: float | None
    avg_spo2: float | None = None
    avg_heart_rate: int | None = None
    avg_respiration: float | None = None
    awake_count: int | None = None
    hrv: float | None = None
    resting_hr: int | None = None
    avg_hrv_7d: float | None = None
    avg_heart_rate_7d: float | None = None

