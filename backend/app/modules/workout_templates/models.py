from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class WorkoutTemplate(Base):
    """Plantilla de entrenamiento de ciclismo reutilizable.

    ``owner_user_id`` nulo = plantilla global (biblioteca del sistema).
    ``structure`` guarda un ``WorkoutIn`` completo (warmup, intervals, cooldown)
    listo para enviarse a Garmin.
    """

    __tablename__ = "workout_templates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    owner_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    sport_type: Mapped[str] = mapped_column(
        String(50), nullable=False, default="cycling", server_default="cycling"
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    planned_tss: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    structure: Mapped[dict] = mapped_column(JSONB, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
