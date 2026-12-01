"""Resumen diario por correo del uso de IA (tarea Celery beat)."""

from __future__ import annotations

import asyncio
import logging
from datetime import date

import app.modules.auth.models  # noqa: F401 — registra 'users' antes de resolver FKs
import app.modules.athletes.models  # noqa: F401
import app.modules.ai_chat.models  # noqa: F401

from sqlalchemy import select

from app.celery_app import celery_app
from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.modules.ai_chat.models import AiUsageDaily
from app.modules.athletes.models import AthleteProfile
from app.modules.auth.models import User
from app.shared import mailer
from app.shared.dates import local_yesterday

logger = logging.getLogger(__name__)


def _fmt_int(n: int | None) -> str:
    return f"{int(n or 0):,}".replace(",", ".")


def _build_html(day: date, rows: list[dict], total: int) -> str:
    body_rows = []
    for r in rows:
        pct = r["percent"]
        color = "#dc2626" if pct >= 90 else "#d97706" if pct >= 70 else "#059669"
        body_rows.append(
            f"""
            <tr>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{r['email']}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right">{_fmt_int(r['tokens_in'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right">{_fmt_int(r['tokens_out'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right">{_fmt_int(r['requests'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right">{_fmt_int(r['limit'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:{color};font-weight:600">{pct:.1f}%</td>
            </tr>
            """
        )

    if not body_rows:
        body_rows.append(
            '<tr><td colspan="6" style="padding:16px;text-align:center;color:#64748b">'
            "Sin consumo de IA registrado este día.</td></tr>"
        )

    return f"""
    <div style="font-family:Inter,Arial,sans-serif;background:#f1f5f9;padding:24px;color:#0f172a">
      <div style="max-width:760px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:24px">
        <p style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#0891b2;font-weight:700;margin:0 0 8px">
          NTT Health &amp; Sport · Uso de IA
        </p>
        <h1 style="margin:0 0 6px;font-size:20px">Resumen del {day.isoformat()}</h1>
        <p style="margin:0 0 18px;color:#475569;font-size:14px">
          Consumo total: <strong>{_fmt_int(total)}</strong> tokens ·
          Usuarios con actividad: <strong>{len(rows)}</strong>
        </p>
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr style="background:#f8fafc;text-align:left">
              <th style="padding:8px 10px;border-bottom:2px solid #e2e8f0">Usuario</th>
              <th style="padding:8px 10px;border-bottom:2px solid #e2e8f0;text-align:right">Tokens in</th>
              <th style="padding:8px 10px;border-bottom:2px solid #e2e8f0;text-align:right">Tokens out</th>
              <th style="padding:8px 10px;border-bottom:2px solid #e2e8f0;text-align:right">Peticiones</th>
              <th style="padding:8px 10px;border-bottom:2px solid #e2e8f0;text-align:right">Límite</th>
              <th style="padding:8px 10px;border-bottom:2px solid #e2e8f0;text-align:right">% consumido</th>
            </tr>
          </thead>
          <tbody>{''.join(body_rows)}</tbody>
        </table>
        <p style="margin:18px 0 0;color:#94a3b8;font-size:11px">
          Correo automático generado por la plataforma. No requiere acción.
        </p>
      </div>
    </div>
    """


async def _collect(day: date) -> tuple[list[dict], int]:
    rows: list[dict] = []
    async with AsyncSessionLocal() as db:
        result = (
            await db.execute(
                select(User, AthleteProfile, AiUsageDaily)
                .outerjoin(AthleteProfile, AthleteProfile.user_id == User.id)
                .outerjoin(
                    AiUsageDaily,
                    (AiUsageDaily.user_id == User.id) & (AiUsageDaily.date == day),
                )
                .order_by(User.email)
            )
        ).all()

        for user, profile, usage in result:
            tokens_in = int(usage.tokens_in) if usage else 0
            tokens_out = int(usage.tokens_out) if usage else 0
            requests = int(usage.requests) if usage else 0
            if tokens_in == 0 and tokens_out == 0 and requests == 0:
                continue
            limit = int(
                (profile.ai_daily_token_limit if profile else None)
                or settings.AI_DAILY_TOKEN_LIMIT
            )
            used = tokens_in + tokens_out
            rows.append(
                {
                    "email": user.email,
                    "tokens_in": tokens_in,
                    "tokens_out": tokens_out,
                    "requests": requests,
                    "limit": limit,
                    "percent": (used / limit * 100) if limit else 0,
                }
            )

    total = sum(r["tokens_in"] + r["tokens_out"] for r in rows)
    return rows, total


async def _send_daily_summary() -> dict:
    from app.core.database import engine

    await engine.dispose()
    day = local_yesterday()
    rows, total = await _collect(day)
    subject = f"Uso de IA · {day.isoformat()} · {_fmt_int(total)} tokens"
    html = _build_html(day, rows, total)

    recipient = settings.AI_USAGE_REPORT_EMAIL
    try:
        await mailer.send_email(recipient, subject, html)
    except mailer.MailNotConfigured:
        logger.warning("Resumen diario de IA no enviado: SMTP no configurado")
        return {"status": "not_configured", "date": day.isoformat(), "users": len(rows)}
    except Exception:
        logger.exception("Error enviando el resumen diario de IA")
        return {"status": "error", "date": day.isoformat(), "users": len(rows)}

    logger.info("Resumen diario de IA enviado a %s (%s usuarios)", recipient, len(rows))
    return {"status": "sent", "date": day.isoformat(), "users": len(rows)}


@celery_app.task(name="ai_chat.daily_usage_email")
def daily_ai_usage_email() -> dict:
    """Envía al admin el uso de IA del día anterior (idempotente, resumen breve si no hay uso)."""
    try:
        return asyncio.run(_send_daily_summary())
    except Exception as exc:  # nunca dejamos caer el worker por un correo
        logger.exception("daily_ai_usage_email failed")
        return {"status": "error", "error": str(exc)}
