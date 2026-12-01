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

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.core.config import settings
from app.core.deps import AdminUser, CurrentUser, DB
from app.modules.ai_chat import repository
from app.modules.ai_chat.schemas import (
    AiReportOut,
    ChatMessageOut,
    ChatMessageRequest,
    ChatResponse,
    ChatSessionOut,
    TokenUsageOut,
)
from app.modules.ai_chat.service import AiKeyNotConfiguredError, ExternalAPIError, RateLimitExceeded, chat
from app.shared.schemas import ok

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
    is_admin = payload.get("role") == "admin"

    # Only admins can specify target_user_id
    target_user_id = None
    if body.target_user_id and is_admin:
        target_user_id = body.target_user_id
    elif body.target_user_id and not is_admin:
        raise HTTPException(status_code=403, detail="Solo administradores pueden consultar datos de otros usuarios")

    try:
        response = await chat(
            db=db,
            user_id=user_id,
            message=body.message,
            session_id=body.session_id,
            target_user_id=target_user_id,
            is_admin=is_admin,
        )
        return response
    except RateLimitExceeded as e:
        raise HTTPException(
            status_code=429,
            detail=f"Has alcanzado el límite diario de tokens ({e.used}/{e.limit}). Inténtalo mañana.",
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
async def get_token_usage(payload: CurrentUser):
    user_id = int(payload["sub"])
    is_admin = payload.get("role") == "admin"
    used = await repository.get_tokens_used_today(user_id) if not is_admin else 0
    return ok(
        TokenUsageOut(
            used_today=used,
            daily_limit=settings.AI_DAILY_TOKEN_LIMIT,
            is_admin=is_admin,
        )
    )


# ── Admin: cleanup expired ────────────────────────────────────────────────────

@router.post("/cleanup")
async def cleanup_expired_reports(db: DB, payload: AdminUser):
    count = await repository.delete_expired_reports(db)
    await db.commit()
    return ok({"deleted_count": count})
