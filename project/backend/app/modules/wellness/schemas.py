from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


# ── Wellness config ────────────────────────────────────────────────────────────

class WellnessFieldDef(BaseModel):
    key: str = Field(..., pattern=r"^[a-z_]+$")
    label: str
    type: str = Field(..., pattern=r"^(scale|boolean|text)$")
    min: int | None = 1
    max: int | None = 10
    order: int = 0
    is_active: bool = True


class WellnessConfigIn(BaseModel):
    fields: list[WellnessFieldDef]


class WellnessConfigOut(BaseModel):
    id: int
    fields: list[dict]
    updated_at: datetime
    updated_by: int | None


# ── Weight entries ─────────────────────────────────────────────────────────────

class WeightEntryIn(BaseModel):
    date: date
    weight_kg: float = Field(..., gt=0, lt=1000)
    notes: str | None = None
    muscle_mass_kg: float | None = None
    water_percentage: float | None = None
    bone_mass_kg: float | None = None
    body_fat_percentage: float | None = None
    visceral_fat: float | None = None
    bmi: float | None = None


class WeightEntryOut(BaseModel):
    id: int
    date: date
    weight_kg: float
    source: str
    notes: str | None
    created_at: datetime
    muscle_mass_kg: float | None = None
    water_percentage: float | None = None
    bone_mass_kg: float | None = None
    body_fat_percentage: float | None = None
    visceral_fat: float | None = None
    bmi: float | None = None


# ── Wellness entries ───────────────────────────────────────────────────────────

class WellnessEntryIn(BaseModel):
    date: date
    values: dict[str, Any]
    notes: str | None = None


class WellnessEntryOut(BaseModel):
    id: int
    date: date
    values: dict[str, Any]
    notes: str | None
    created_at: datetime
    updated_at: datetime


# ── Training comments ──────────────────────────────────────────────────────────

class TrainingCommentIn(BaseModel):
    activity_id: int | None = None
    comment: str = Field(..., min_length=1, max_length=2000)
    sensation: str = Field(..., pattern=r"^(muy_mal|mal|normal|bien|muy_bien)$")


class TrainingCommentOut(BaseModel):
    id: int
    activity_id: int | None
    activity_name: str | None
    comment: str
    sensation: str
    created_at: datetime


# ── Performance factors ────────────────────────────────────────────────────────

class PerformanceFactorIn(BaseModel):
    date: date
    title: str = Field(..., min_length=1, max_length=200)
    category: Literal[
        "sueño", "nutrición", "trabajo", "familia",
        "enfermedad", "viaje", "clima", "equipamiento", "otro"
    ]
    impact: Literal["positivo", "neutro", "negativo"]
    notes: str | None = None


class PerformanceFactorOut(BaseModel):
    id: int
    date: date
    title: str
    category: str
    impact: str
    notes: str | None
    created_at: datetime
