from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class MeasurementFieldDef(BaseModel):
    key: str = Field(..., min_length=1, max_length=50)
    label: str = Field(..., min_length=1, max_length=100)
    unit: str = Field("", max_length=50)
    sort_order: int = 0


class MeasurementDefinitionIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str | None = None
    color: str | None = None
    fields: list[MeasurementFieldDef] = []


class MeasurementDefinitionUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=200)
    description: str | None = None
    color: str | None = None
    fields: list[MeasurementFieldDef] | None = None


class MeasurementDefinitionOut(BaseModel):
    id: int
    user_id: int
    name: str
    description: str | None
    color: str | None
    fields: list[dict]
    created_at: datetime
    updated_at: datetime


class MeasurementEntryIn(BaseModel):
    definition_id: int
    measured_at: datetime | None = None  # defaults to utcnow() in service
    notes: str | None = None
    values: dict[str, Any] = {}


class MeasurementEntryOut(BaseModel):
    id: int
    user_id: int
    definition_id: int
    definition_name: str
    measured_at: datetime
    notes: str | None
    values: dict[str, Any]
    fields: list[dict]
    created_at: datetime
