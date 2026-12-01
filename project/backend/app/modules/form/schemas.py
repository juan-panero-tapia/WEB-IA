from datetime import date, datetime

from pydantic import BaseModel


class FormPoint(BaseModel):
    """One day of form/fitness data."""

    date: date
    source: str
    ctl: float | None
    atl: float | None
    tsb: float | None
    hrv: float | None
    resting_hr: int | None
    synced_at: datetime


class FormSummary(BaseModel):
    """Latest snapshot of form metrics."""

    date: date | None
    ctl: float | None
    atl: float | None
    tsb: float | None
    hrv: float | None
    resting_hr: int | None
    hrv_rolling7: float | None
    rhr_rolling7: float | None
