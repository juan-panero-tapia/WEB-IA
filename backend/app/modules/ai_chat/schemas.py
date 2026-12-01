"""
AI Chat schemas — request/response DTOs.
"""
from datetime import date, datetime

from pydantic import BaseModel, Field


class ChatMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    session_id: int | None = None
    # Admin can specify target user to query about
    target_user_id: int | None = None


class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    report_id: int | None = None
    report_filename: str | None = None
    action_result: dict | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatSessionOut(BaseModel):
    id: int
    is_active: bool
    target_user_id: int | None = None
    created_at: datetime
    updated_at: datetime
    last_message: str | None = None

    model_config = {"from_attributes": True}


class ChatResponse(BaseModel):
    message: ChatMessageOut
    session_id: int
    tokens_used_today: int
    daily_limit: int


class WorkoutActionRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=80)
    date: str | None = None
    warmup_minutes: int | None = Field(default=None, ge=0, le=180)
    warmup_watts: int | None = Field(default=None, ge=0, le=2000)
    warmup_zone: int | None = Field(default=None, ge=1, le=7)
    repetitions: int = Field(..., ge=1, le=100)
    work_minutes: int = Field(..., ge=1, le=120)
    work_watts: int | None = Field(default=None, ge=0, le=2000)
    work_zone: int | None = Field(default=None, ge=1, le=7)
    recovery_minutes: int | None = Field(default=None, ge=0, le=120)
    recovery_watts: int | None = Field(default=None, ge=0, le=2000)
    recovery_zone: int | None = Field(default=None, ge=1, le=7)
    cooldown_minutes: int | None = Field(default=None, ge=0, le=180)
    cooldown_watts: int | None = Field(default=None, ge=0, le=2000)
    cooldown_zone: int | None = Field(default=None, ge=1, le=7)


class AiReportOut(BaseModel):
    id: int
    title: str
    description: str | None = None
    filename: str
    created_at: datetime
    expires_at: datetime | None = None

    model_config = {"from_attributes": True}


class TokenUsageOut(BaseModel):
    used_today: int
    daily_limit: int
    is_admin: bool
    tokens_in: int = 0
    tokens_out: int = 0
    requests: int = 0
    ai_enabled: bool = True
    role: str | None = None


class AiUsageRowOut(BaseModel):
    user_id: int
    email: str
    name: str | None = None
    date: date
    tokens_in: int
    tokens_out: int
    requests: int
    daily_limit: int
    percent: float
