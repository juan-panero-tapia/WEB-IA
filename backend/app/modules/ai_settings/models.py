"""
AI Provider Keys and Access Grants — ORM models.

Two tables:
- ai_provider_keys : stores API keys (platform-owned when user_id=NULL, or athlete-owned)
- ai_access_grants : records which athlete can use which platform key
"""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class AiProviderKey(Base):
    """
    An AI API key that can be used for the chat service.

    user_id = None  → platform key; managed by admins, shared via grants.
    user_id = X     → personal key owned and used exclusively by athlete X.

    The raw API key is never stored in plaintext. It is encrypted with
    the same Fernet cipher used by the integrations module.
    """

    __tablename__ = "ai_provider_keys"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    # deepseek | openai | groq | together | anthropic (openai-compat only)
    provider: Mapped[str] = mapped_column(String(50), nullable=False)
    encrypted_key: Mapped[str] = mapped_column(Text, nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    base_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    label: Mapped[str] = mapped_column(String(100), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class AiAccessGrant(Base):
    """
    Grants a specific athlete the right to use a specific platform-owned key.
    Each athlete-key pair is unique (no duplicate grants).
    """

    __tablename__ = "ai_access_grants"
    __table_args__ = (UniqueConstraint("athlete_user_id", "key_id", name="uq_ai_access_grant"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    athlete_user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    key_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("ai_provider_keys.id", ondelete="CASCADE"),
        nullable=False,
    )
    granted_by_user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    granted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
