from datetime import date, datetime

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func, text

from app.core.database import Base


class StressTest(Base):
    __tablename__ = "stress_tests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    test_type: Mapped[str] = mapped_column(String(50), nullable=False, server_default="custom")
    date: Mapped[date] = mapped_column(Date, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    # [{key, label, value, unit}] — coach-defined targets
    expected_values: Mapped[list] = mapped_column(JSONB, nullable=False, server_default=text("'[]'::jsonb"))
    # {col_key: {label, unit}} — display metadata for data columns
    column_meta: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default=text("'{}'::jsonb"))
    file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # CPET analysis results — populated by POST /stress-tests/{id}/analyze
    analysis_results: Mapped[dict | None] = mapped_column(JSONB, nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StressTestDataPoint(Base):
    __tablename__ = "stress_test_data_points"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    test_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("stress_tests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    elapsed_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    # {col_key: numeric_value} — all measurements at this time point
    values: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default=text("'{}'::jsonb"))
    seq: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
