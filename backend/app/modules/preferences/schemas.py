from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class PreferenceIn(BaseModel):
    value: Any


class PreferenceOut(BaseModel):
    key: str
    value: Any
    updated_at: datetime | None = None


class PreferenceKey(BaseModel):
    key: str = Field(..., min_length=1, max_length=120)
