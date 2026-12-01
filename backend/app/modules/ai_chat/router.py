"""
AI Chat router — API endpoints for the AI coaching chatbot.

Routes (prefixed with /ai-chat):
  POST /ai-chat/message                    Send a message to the AI coach
  GET  /ai-chat/sessions                   List chat sessions
  GET  /ai-chat/sessions/{id}/messages     Get messages for a session
  DELETE /ai-chat/sessions/{id}            Close/delete a session
  GET  /ai-chat/reports                    List AI-generated reports
  GET  /ai-chat/reports/{id}/download      Download AI report PDF
  DELETE /ai-chat/reports/{id}             Delete an AI report
  GET  /ai-chat/token-usage               Get current token usage
  POST /ai-chat/cleanup                    Admin: cleanup expired reports
"""
from __future__ import annotations

import io
import logging

from datetime import date as date_type

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.core.config import settings
from app.core.deps import AdminUser, CurrentUser, DB, can_read_athlete
from app.modules.ai_chat import repository
from app.modules.ai_chat.schemas import (
    AiReportOut,
    AiUsageRowOut,
    ChatMessageOut,
    ChatMessageRequest,
    ChatResponse,
    ChatSessionOut,
    TokenUsageOut,
)
from app.modules.ai_chat.service import (
    AiDisabledError,
    AiKeyNotConfiguredError,
    ExternalAPIError,
    RateLimitExceeded,
    chat,
)
from app.modules.athletes.models import AthleteProfile
from app.modules.auth.models import User
from app.shared.dates import local_today
from app.shared.schemas import ok
from sqlalchemy import select

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ai-chat", tags=["ai-chat"])


# ── Send message ───────────────────────────────────────────────────────────────

@router.post("/message", response_model=ChatResponse)
async def send_message(
    body: ChatMessageRequest,
    db: DB,
    payload: CurrentUser,
):
    user_id = int(payload["sub"])
    role = payload.get("role")
    is_admin = role == "admin"

    # Admin y entrenador asignado pueden consultar sobre otro atleta.
    target_user_id = None
    if body.target_user_id and body.target_user_id != user_id:
        if not await can_read_athlete(payload, body.target_user_id, db):
            raise HTTPException(
                status_code=403,
                detail="No puedes consultar los datos de este usuario",
            )
        target_user_id = body.target_user_id

    try:
        response = await chat(
            db=db,
            user_id=user_id,
            message=body.message,
            session_id=body.session_id,
            target_user_id=target_user_id,
            is_admin=is_admin,
            role=role,
        )
        return response
    except RateLimitExceeded as e:
        raise HTTPException(
            status_code=429,
            detail=(
                f"Has agotado tus {e.limit:,} tokens de IA de hoy ({e.used:,} usados). "
                "Se renueva mañana a las 00:00."
            ),
        )
    except AiDisabledError:
        raise HTTPException(
            status_code=403,
            detail=(
                "Tu acceso a la IA está desactivado. "
                "Pide al administrador que lo active en tu perfil."
            ),
        )
    except AiKeyNotConfiguredError:
        raise HTTPException(
            status_code=402,
            detail=(
                "No hay ninguna clave de IA configurada. "
                "Añade tu propia clave en Mi Perfil → Configuración de IA, "
                "o contacta al administrador para que te conceda acceso."
            ),
        )
    except ExternalAPIError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


# ── Sessions ───────────────────────────────────────────────────────────────────

@router.get("/sessions")
async def list_sessions(db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    sessions = await repository.list_sessions(db, user_id)
    items = []
    for s in sessions:
        preview = await repository.get_last_message_preview(db, s.id)
        items.append(
            ChatSessionOut(
                id=s.id,
                is_active=s.is_active,
                target_user_id=s.target_user_id,
                created_at=s.created_at,
                updated_at=s.updated_at,
                last_message=preview,
            )
        )
    return ok(items)


@router.get("/sessions/{session_id}/messages")
async def get_session_messages(
    session_id: int, db: DB, payload: CurrentUser
):
    user_id = int(payload["sub"])
    session = await repository.get_session(db, session_id)
    if not session or session.user_id != user_id:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    messages = await repository.get_session_messages(db, session_id)
    # Enrich with report filenames
    items = []
    for m in messages:
        report_filename = None
        if m.report_id:
            report = await repository.get_report(db, m.report_id)
            if report:
                report_filename = report.filename
        items.append(
            ChatMessageOut(
                id=m.id,
                role=m.role,
                content=m.content,
                report_id=m.report_id,
                report_filename=report_filename,
                created_at=m.created_at,
            )
        )
    return ok(items)


@router.delete("/sessions/{session_id}")
async def close_session(session_id: int, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    session = await repository.get_session(db, session_id)
    if not session or session.user_id != user_id:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")
    await repository.close_session(db, session_id)
    await db.commit()
    return ok({"closed": True})


# ── Reports ────────────────────────────────────────────────────────────────────

@router.get("/reports")
async def list_reports(db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    reports = await repository.list_reports(db, user_id)
    return ok([
        AiReportOut(
            id=r.id,
            title=r.title,
            description=r.description,
            filename=r.filename,
            created_at=r.created_at,
            expires_at=r.expires_at,
        )
        for r in reports
    ])


@router.get("/reports/user/{target_user_id}")
async def list_user_reports(target_user_id: int, db: DB, payload: AdminUser):
    """Admin: list AI reports for a specific user."""
    reports = await repository.list_reports(db, target_user_id)
    return ok([
        AiReportOut(
            id=r.id,
            title=r.title,
            description=r.description,
            filename=r.filename,
            created_at=r.created_at,
            expires_at=r.expires_at,
        )
        for r in reports
    ])


@router.get("/reports/{report_id}/download")
async def download_report(report_id: int, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    is_admin = payload.get("role") == "admin"
    report = await repository.get_report(db, report_id)

    if not report:
        raise HTTPException(status_code=404, detail="Informe no encontrado")
    if report.user_id != user_id and not is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")

    return StreamingResponse(
        io.BytesIO(report.pdf_data),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{report.filename}"'
        },
    )


@router.delete("/reports/{report_id}")
async def delete_report(report_id: int, db: DB, payload: CurrentUser):
    user_id = int(payload["sub"])
    is_admin = payload.get("role") == "admin"
    report = await repository.get_report(db, report_id)

    if not report:
        raise HTTPException(status_code=404, detail="Informe no encontrado")
    if report.user_id != user_id and not is_admin:
        raise HTTPException(status_code=403, detail="No autorizado")

    await db.delete(report)
    await db.commit()
    return ok({"deleted": True})


# ── Token usage ────────────────────────────────────────────────────────────────

@router.get("/token-usage")
async def get_token_usage(payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    role = payload.get("role")
    is_admin = role == "admin"
    today = local_today()

    profile = await db.scalar(
        select(AthleteProfile).where(AthleteProfile.user_id == user_id)
    )
    daily_limit = (
        profile.ai_daily_token_limit
        if profile and profile.ai_daily_token_limit
        else settings.AI_DAILY_TOKEN_LIMIT
    )
    row = await repository.get_daily_usage(db, user_id, today)
    used = int(row.tokens_in + row.tokens_out) if row else 0

    return ok(
        TokenUsageOut(
            used_today=used,
            daily_limit=daily_limit,
            is_admin=is_admin,
            tokens_in=int(row.tokens_in) if row else 0,
            tokens_out=int(row.tokens_out) if row else 0,
            requests=int(row.requests) if row else 0,
            ai_enabled=(
                bool(profile.ai_enabled) if profile else False
            ) or role not in (None, "athlete"),
            role=role,
        )
    )


@router.get("/usage")
async def get_ai_usage(
    payload: CurrentUser,
    db: DB,
    date_str: str | None = Query(default=None, alias="date"),
):
    """Consumo de IA por usuario y día (admin: todos; resto: el suyo)."""
    try:
        day = date_type.fromisoformat(date_str) if date_str else local_today()
    except ValueError:
        raise HTTPException(status_code=400, detail="Fecha inválida (YYYY-MM-DD)")

    role = payload.get("role")
    user_id = int(payload["sub"])

    if role != "admin":
        row = await repository.get_daily_usage(db, user_id, day)
        profile = await db.scalar(
            select(AthleteProfile).where(AthleteProfile.user_id == user_id)
        )
        limit = (
            profile.ai_daily_token_limit
            if profile and profile.ai_daily_token_limit
            else settings.AI_DAILY_TOKEN_LIMIT
        )
        total = int(row.tokens_in + row.tokens_out) if row else 0
        user_row = await db.get(User, user_id)
        return ok(
            [
                AiUsageRowOut(
                    user_id=user_id,
                    email=user_row.email if user_row else "",
                    date=day,
                    tokens_in=int(row.tokens_in) if row else 0,
                    tokens_out=int(row.tokens_out) if row else 0,
                    requests=int(row.requests) if row else 0,
                    daily_limit=limit,
                    percent=round(total / limit * 100, 1) if limit else 0,
                ).model_dump()
            ]
        )

    rows = await repository.list_usage_for_day(db, day)
    usage_by_user = {r.user_id: r for r in rows}

    result = (
        await db.execute(
            select(User, AthleteProfile)
            .outerjoin(AthleteProfile, AthleteProfile.user_id == User.id)
            .order_by(User.email)
        )
    ).all()

    items = []
    for user, profile in result:
        row = usage_by_user.get(user.id)
        limit = (
            profile.ai_daily_token_limit
            if profile and profile.ai_daily_token_limit
            else settings.AI_DAILY_TOKEN_LIMIT
        )
        total = int(row.tokens_in + row.tokens_out) if row else 0
        items.append(
            AiUsageRowOut(
                user_id=user.id,
                email=user.email,
                name=(
                    f"{profile.first_name} {profile.last_name}".strip() if profile else None
                ),
                date=day,
                tokens_in=int(row.tokens_in) if row else 0,
                tokens_out=int(row.tokens_out) if row else 0,
                requests=int(row.requests) if row else 0,
                daily_limit=limit,
                percent=round(total / limit * 100, 1) if limit else 0,
            ).model_dump()
        )
    return ok(items)


# ── Admin: cleanup expired ────────────────────────────────────────────────────

@router.post("/cleanup")
async def cleanup_expired_reports(db: DB, payload: AdminUser):
    count = await repository.delete_expired_reports(db)
    await db.commit()
    return ok({"deleted_count": count})
