"""Minimal async email sending on top of the standard library.

SMTP is optional: when it is not configured the helpers log a warning and
return ``False`` instead of raising, so syncs and imports never fail because
notifications could not be delivered.
"""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import settings

logger = logging.getLogger(__name__)


def _send_sync(
    recipients: list[str],
    subject: str,
    text: str,
    html: str | None,
) -> bool:
    sender = settings.SMTP_FROM or settings.SMTP_USER
    if not settings.smtp_configured or not sender:
        logger.warning("SMTP not configured; skipping email %r", subject)
        return False

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = formataddr((settings.SMTP_FROM_NAME, sender))
    message["To"] = ", ".join(recipients)
    message.set_content(text)
    if html:
        message.add_alternative(html, subtype="html")

    try:
        if settings.SMTP_PORT == 465:
            smtp: smtplib.SMTP = smtplib.SMTP_SSL(
                settings.SMTP_HOST,
                settings.SMTP_PORT,
                timeout=25,
                context=ssl.create_default_context(),
            )
        else:
            smtp = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=25)
        with smtp:
            smtp.ehlo()
            if settings.SMTP_USE_TLS and settings.SMTP_PORT != 465:
                smtp.starttls(context=ssl.create_default_context())
                smtp.ehlo()
            if settings.SMTP_USER:
                smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            smtp.send_message(message)
        return True
    except Exception:  # pragma: no cover - network errors are environment specific
        logger.exception("Failed to send email %r to %s", subject, recipients)
        return False


async def send_email(
    recipients: list[str],
    subject: str,
    text: str,
    html: str | None = None,
) -> bool:
    """Send an email without blocking the event loop. Returns success flag."""
    cleaned = sorted({email.strip() for email in recipients if email and "@" in email})
    if not cleaned:
        logger.warning("No valid recipients for email %r", subject)
        return False
    return await asyncio.to_thread(_send_sync, cleaned, subject, text, html)


def render_notification_html(title: str, intro: str, rows: list[tuple[str, str]], footer: str = "") -> str:
    cells = "".join(
        f"<tr><td style='padding:6px 12px;color:#64748b'>{label}</td>"
        f"<td style='padding:6px 12px;font-weight:600'>{value}</td></tr>"
        for label, value in rows
    )
    return (
        "<div style='font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:560px'>"
        f"<h2 style='margin:0 0 8px'>{title}</h2>"
        f"<p style='color:#475569;margin:0 0 16px'>{intro}</p>"
        f"<table style='border-collapse:collapse;background:#f8fafc;border-radius:8px'>{cells}</table>"
        f"<p style='color:#94a3b8;font-size:12px;margin-top:18px'>{footer}</p>"
        "</div>"
    )
