"""
AI Chat repository — DB operations for sessions, messages, and reports.
Token usage tracking via Redis.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import redis.asyncio as aioredis
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.ai_chat.models import AiReport, AiUsageDaily, ChatMessage, ChatSession

_redis: aioredis.Redis | None = None


async def _get_redis() -> aioredis.Redis:
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
    return _redis


# ── Token usage (Redis) ────────────────────────────────────────────────────────

def _token_key(user_id: int) -> str:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return f"ai_tokens:{user_id}:{today}"


async def get_tokens_used_today(user_id: int) -> int:
    r = await _get_redis()
    val = await r.get(_token_key(user_id))
    return int(val) if val else 0


async def increment_tokens(user_id: int, tokens: int) -> int:
    r = await _get_redis()
    key = _token_key(user_id)
    new_val = await r.incrby(key, tokens)
    await r.expire(key, 172800)  # 48h TTL for auto-cleanup
    return int(new_val)


# ── Token usage (DB, por usuario y día) ────────────────────────────────────────


async def add_daily_usage(
    db: AsyncSession,
    user_id: int,
    day,
    tokens_in: int = 0,
    tokens_out: int = 0,
    requests: int = 1,
) -> None:
    """Suma consumo al registro diario del usuario (upsert atómico)."""
    stmt = pg_insert(AiUsageDaily).values(
        user_id=user_id,
        date=day,
        tokens_in=max(tokens_in, 0),
        tokens_out=max(tokens_out, 0),
        requests=max(requests, 0),
    )
    stmt = stmt.on_conflict_do_update(
        constraint="uq_ai_usage_daily_user_date",
        set_={
            "tokens_in": AiUsageDaily.__table__.c.tokens_in + stmt.excluded.tokens_in,
            "tokens_out": AiUsageDaily.__table__.c.tokens_out + stmt.excluded.tokens_out,
            "requests": AiUsageDaily.__table__.c.requests + stmt.excluded.requests,
        },
    )
    await db.execute(stmt)


async def get_daily_usage(db: AsyncSession, user_id: int, day) -> AiUsageDaily | None:
    return await db.scalar(
        select(AiUsageDaily).where(
            AiUsageDaily.user_id == user_id, AiUsageDaily.date == day
        )
    )


async def get_tokens_used_on(db: AsyncSession, user_id: int, day) -> int:
    row = await get_daily_usage(db, user_id, day)
    return int(row.tokens_in + row.tokens_out) if row else 0


async def list_usage_for_day(db: AsyncSession, day) -> list[AiUsageDaily]:
    result = await db.execute(
        select(AiUsageDaily)
        .where(AiUsageDaily.date == day)
        .order_by(AiUsageDaily.user_id)
    )
    return list(result.scalars().all())


async def list_usage_by_date_range(db: AsyncSession, start, end) -> list[AiUsageDaily]:
    result = await db.execute(
        select(AiUsageDaily)
        .where(AiUsageDaily.date >= start, AiUsageDaily.date <= end)
        .order_by(AiUsageDaily.date, AiUsageDaily.user_id)
    )
    return list(result.scalars().all())


async def sum_tokens_on(db: AsyncSession, day) -> int:
    total = await db.scalar(
        select(func.coalesce(func.sum(AiUsageDaily.tokens_in + AiUsageDaily.tokens_out), 0)).where(
            AiUsageDaily.date == day
        )
    )
    return int(total or 0)


# ── Chat sessions ──────────────────────────────────────────────────────────────

async def create_session(
    db: AsyncSession,
    user_id: int,
    target_user_id: int | None = None,
) -> ChatSession:
    session = ChatSession(user_id=user_id, target_user_id=target_user_id)
    db.add(session)
    await db.flush()
    return session


async def get_session(db: AsyncSession, session_id: int) -> ChatSession | None:
    return await db.get(ChatSession, session_id)


async def close_session(db: AsyncSession, session_id: int) -> None:
    await db.execute(
        update(ChatSession)
        .where(ChatSession.id == session_id)
        .values(is_active=False)
    )


async def list_sessions(
    db: AsyncSession, user_id: int, limit: int = 20
) -> list[ChatSession]:
    result = await db.execute(
        select(ChatSession)
        .where(ChatSession.user_id == user_id)
        .order_by(ChatSession.updated_at.desc())
        .limit(limit)
    )
    return list(result.scalars().all())


async def get_active_session(
    db: AsyncSession, user_id: int
) -> ChatSession | None:
    result = await db.execute(
        select(ChatSession)
        .where(ChatSession.user_id == user_id, ChatSession.is_active.is_(True))
        .order_by(ChatSession.updated_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


# ── Chat messages ──────────────────────────────────────────────────────────────

async def add_message(
    db: AsyncSession,
    session_id: int,
    role: str,
    content: str,
    tokens_used: int = 0,
    report_id: int | None = None,
) -> ChatMessage:
    msg = ChatMessage(
        session_id=session_id,
        role=role,
        content=content,
        tokens_used=tokens_used,
        report_id=report_id,
    )
    db.add(msg)
    await db.flush()
    # Touch session updated_at
    await db.execute(
        update(ChatSession)
        .where(ChatSession.id == session_id)
        .values(updated_at=datetime.now(timezone.utc))
    )
    return msg


async def get_session_messages(
    db: AsyncSession, session_id: int, limit: int | None = None
) -> list[ChatMessage]:
    q = (
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    if limit:
        q = q.limit(limit)
    result = await db.execute(q)
    return list(result.scalars().all())


async def get_last_message_preview(
    db: AsyncSession, session_id: int
) -> str | None:
    result = await db.execute(
        select(ChatMessage.content)
        .where(ChatMessage.session_id == session_id, ChatMessage.role == "user")
        .order_by(ChatMessage.created_at.desc())
        .limit(1)
    )
    content = result.scalar_one_or_none()
    if content:
        return content[:100] + ("…" if len(content) > 100 else "")
    return None


# ── AI Reports ─────────────────────────────────────────────────────────────────

async def create_report(
    db: AsyncSession,
    user_id: int,
    session_id: int | None,
    title: str,
    description: str | None,
    filename: str,
    pdf_data: bytes,
    ttl_days: int = 0,
) -> AiReport:
    expires_at = None
    if ttl_days > 0:
        expires_at = datetime.now(timezone.utc) + timedelta(days=ttl_days)
    report = AiReport(
        user_id=user_id,
        session_id=session_id,
        title=title,
        description=description,
        filename=filename,
        pdf_data=pdf_data,
        expires_at=expires_at,
    )
    db.add(report)
    await db.flush()
    return report


async def get_report(db: AsyncSession, report_id: int) -> AiReport | None:
    return await db.get(AiReport, report_id)


async def list_reports(
    db: AsyncSession, user_id: int, limit: int = 50
) -> list[AiReport]:
    now = datetime.now(timezone.utc)
    result = await db.execute(
        select(AiReport)
        .where(
            AiReport.user_id == user_id,
            (AiReport.expires_at.is_(None)) | (AiReport.expires_at > now),
        )
        .order_by(AiReport.created_at.desc())
        .limit(limit)
    )
    return list(result.scalars().all())


async def delete_expired_reports(db: AsyncSession) -> int:
    """Delete reports past their TTL. Returns count deleted."""
    now = datetime.now(timezone.utc)
    result = await db.execute(
        select(AiReport).where(
            AiReport.expires_at.isnot(None),
            AiReport.expires_at <= now,
        )
    )
    expired = result.scalars().all()
    for report in expired:
        await db.delete(report)
    await db.flush()
    return len(expired)
