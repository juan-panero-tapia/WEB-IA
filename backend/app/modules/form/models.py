"""Form / fitness metrics — owned by the `form` module.

Stores daily CTL/ATL/TSB/HRV/RHR values sourced from external integrations
(Intervals.icu primarily, with resting_hr also populated by Garmin sync).

The table name `wellness_records` is kept for backwards compatibility — the
data semantics describe fitness/form, not subjective wellness (see the
`wellness` module for survey data).
"""
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class FormRecord(Base):
    """Daily fitness/form metrics: CTL, ATL, TSB, HRV, resting HR."""

    __tablename__ = "wellness_records"
    __table_args__ = (UniqueConstraint("user_id", "date", "source"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(50), default="intervals_icu", nullable=False)
    ctl: Mapped[float | None] = mapped_column(Numeric(8, 4), nullable=True)
    atl: Mapped[float | None] = mapped_column(Numeric(8, 4), nullable=True)
    tsb: Mapped[float | None] = mapped_column(Numeric(8, 4), nullable=True)
    hrv: Mapped[float | None] = mapped_column(Numeric(8, 4), nullable=True)
    resting_hr: Mapped[int | None] = mapped_column(Integer, nullable=True)
    synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
