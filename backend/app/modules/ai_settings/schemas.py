"""
Pydantic schemas for the AI Settings module.
"""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

VALID_PROVIDERS = {"deepseek", "openai", "groq", "together"}

PROVIDER_DEFAULTS: dict[str, dict] = {
    "deepseek": {
        "base_url": "https://api.deepseek.com",
        "model": "deepseek-v4-flash",
    },
    "openai": {
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
    },
    "groq": {
        "base_url": "https://api.groq.com/openai/v1",
        "model": "llama-3.3-70b-versatile",
    },
    "together": {
        "base_url": "https://api.together.xyz/v1",
        "model": "meta-llama/Llama-3-70b-chat-hf",
    },
}


# ── Shared ─────────────────────────────────────────────────────────────────────

class AiKeyIn(BaseModel):
    provider: str = Field(..., description="deepseek | openai | groq | together")
    api_key: str = Field(..., min_length=8)
    model: str = Field(..., min_length=1, max_length=100)
    label: str = Field(..., min_length=1, max_length=100)
    base_url: str | None = Field(None, description="Custom API endpoint (optional)")


class AiKeyUpdate(BaseModel):
    api_key: str | None = Field(None, min_length=8)
    model: str | None = Field(None, min_length=1, max_length=100)
    label: str | None = Field(None, min_length=1, max_length=100)
    base_url: str | None = None
    is_active: bool | None = None


class AiKeyOut(BaseModel):
    id: int
    provider: str
    model: str
    label: str
    is_active: bool
    key_masked: str
    base_url: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ── Grants ─────────────────────────────────────────────────────────────────────

class AiGrantIn(BaseModel):
    athlete_user_id: int
    key_id: int


class AiGrantOut(BaseModel):
    """Used by admin to see all grants."""
    id: int
    athlete_user_id: int
    athlete_name: str
    athlete_email: str
    key_id: int
    key_label: str
    key_provider: str
    key_model: str
    granted_at: datetime

    model_config = {"from_attributes": True}


class MyAiAccessOut(BaseModel):
    """Used by athletes to see which platform keys they can access."""
    grant_id: int
    key_id: int
    key_label: str
    key_provider: str
    key_model: str
    granted_at: datetime

    model_config = {"from_attributes": True}


# ── AI key resolution result (internal) ───────────────────────────────────────

class ResolvedAiConfig:
    """Result of resolving which AI config to use for a given user."""

    def __init__(self, api_key: str, model: str, base_url: str, source: str) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = base_url
        self.source = source  # "own" | "granted" | "env"
