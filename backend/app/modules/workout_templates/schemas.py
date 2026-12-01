from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

WorkoutCategory = Literal[
    "recovery",
    "endurance",
    "tempo",
    "sweet_spot",
    "threshold",
    "vo2max",
    "anaerobic",
    "sprints",
    "strength",
    "race_sim",
    "test",
]


class WorkoutTemplateIn(BaseModel):
    """Crear una plantilla propia (solo admin)."""

    name: str = Field(min_length=1, max_length=120)
    category: WorkoutCategory
    sport_type: str = Field(default="cycling", max_length=50)
    description: str | None = None
    duration_seconds: int = Field(default=0, ge=0, le=86400)
    planned_tss: float | None = Field(default=None, ge=0, le=2000)
    structure: dict = Field(description="WorkoutIn: {warmup, intervals, cooldown}")


class WorkoutTemplateOut(BaseModel):
    id: int
    owner_user_id: int | None
    name: str
    category: str
    sport_type: str
    description: str | None
    duration_seconds: int
    planned_tss: float | None
    structure: dict
    is_active: bool

    model_config = {"from_attributes": True}


class PrescribeTemplateIn(BaseModel):
    """Programar una plantilla en una fecha del calendario.

    ``athlete_id`` permite al entrenador (o admin) prescribir a uno de sus
    atletas; si se omite, la plantilla se prescribe sobre uno mismo.
    """

    date: date
    athlete_id: int | None = None
