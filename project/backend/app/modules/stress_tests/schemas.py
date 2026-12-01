from datetime import date as Date, datetime
from typing import Any

from pydantic import BaseModel


class ExpectedValueItem(BaseModel):
    key: str
    label: str
    value: float
    unit: str | None = None


class ColumnMetaItem(BaseModel):
    label: str
    unit: str | None = None


class StressTestUpdate(BaseModel):
    name: str | None = None
    test_type: str | None = None
    date: Date | None = None
    notes: str | None = None
    expected_values: list[ExpectedValueItem] | None = None
    column_meta: dict[str, ColumnMetaItem] | None = None


class DataPointOut(BaseModel):
    id: int
    elapsed_seconds: float
    values: dict[str, Any]
    seq: int

    model_config = {"from_attributes": True}


class StressTestOut(BaseModel):
    id: int
    user_id: int
    name: str
    test_type: str
    date: Date
    notes: str | None
    expected_values: list[ExpectedValueItem]
    column_meta: dict[str, ColumnMetaItem]
    file_name: str | None
    point_count: int
    has_analysis: bool = False
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class CpetAnalyzeRequest(BaseModel):
    peso_kg: float | None = None


class StressTestDetailOut(StressTestOut):
    data_points: list[DataPointOut]
    columns: list[str]
    analysis_results: dict[str, Any] | None = None
