from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class SleepRecord(Base):
    """Nightly sleep data."""

    __tablename__ = "sleep_records"
    __table_args__ = (UniqueConstraint("user_id", "date", "source"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(50), nullable=False, server_default="garmin")
    total_sleep_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    deep_sleep_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rem_sleep_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    light_sleep_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    awake_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    avg_spo2: Mapped[float | None] = mapped_column(Numeric(6, 2), nullable=True)
    avg_heart_rate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    avg_respiration: Mapped[float | None] = mapped_column(Numeric(6, 2), nullable=True)
    sleep_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Real sleep start time in UTC (from Garmin's sleepStartTimestampGMT)
    sleep_start_utc: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Raw sleep phase epochs from Garmin (list of {startGMT, endGMT, activityLevel})
    sleep_levels_raw: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
