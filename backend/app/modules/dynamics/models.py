from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class ActivityEvaluation(Base):
    """Cached, relative evaluation of one activity.

    The heavy part (reading the per-second stream and computing best power /
    best distance values) is done once and stored here.  Relative metrics
    (percentile, rank, records) are recomputed from the small JSON payloads of
    the other rows, never from the streams themselves.
    """

    __tablename__ = "activity_evaluations"
    __table_args__ = (UniqueConstraint("user_id", "activity_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    activity_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("activity_records.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    discipline: Mapped[str] = mapped_column(String(30), nullable=False, index=True)

    # {seconds: watts} and {meters: seconds} as JSON objects (keys are strings)
    best_power_json: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default="{}")
    best_distance_json: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default="{}")

    records_json: Mapped[list] = mapped_column(JSONB, nullable=False, server_default="[]")
    has_records: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    # AI coach reading generated from the evaluation, cached to avoid repeat calls
    coach_reading_json: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default="{}")
    coach_reading_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    score: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    percentile: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    label: Mapped[str | None] = mapped_column(String(40), nullable=True)
    rank: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rank_of: Mapped[int | None] = mapped_column(Integer, nullable=True)

    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
