from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class TrainingPeaksToken(Base):
    """Tokens OAuth2 de TrainingPeaks, cifrados con app.modules.integrations.crypto.

    ``access_token`` y ``refresh_token`` guardan el valor cifrado (Fernet) del
    token, nunca en claro.
    """

    __tablename__ = "trainingpeaks_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    access_token: Mapped[str] = mapped_column(Text, nullable=False)
    refresh_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scope: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class TrainingPeaksWorkout(Base):
    """Workout normalizado desde TrainingPeaks (planificado o completado)."""

    __tablename__ = "trainingpeaks_workouts"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "tp_workout_id", "workout_type", name="uq_tp_workouts_user_ext_type"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    tp_workout_id: Mapped[str] = mapped_column(String(64), nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    sport: Mapped[str | None] = mapped_column(String(50), nullable=True)
    workout_type: Mapped[str] = mapped_column(String(30), nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tss: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    zone_summary: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    structure: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    raw: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
