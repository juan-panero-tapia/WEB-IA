"""Envío de correo por SMTP (Google Workspace / Gmail).

Requiere una contraseña de aplicación de Google (no la contraseña normal de la
cuenta) y STARTTLS en el puerto 587.
"""

from __future__ import annotations

import asyncio
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import settings


class MailNotConfigured(RuntimeError):
    pass


def is_configured() -> bool:
    return bool(settings.SMTP_USER and settings.SMTP_PASSWORD)


def _send_sync(to: str, subject: str, html: str, text: str | None) -> None:
    if not is_configured():
        raise MailNotConfigured(
            "El correo no está configurado (faltan SMTP_USER y SMTP_PASSWORD)."
        )

    msg = EmailMessage()
    msg["From"] = formataddr((settings.SMTP_FROM_NAME, settings.SMTP_FROM or settings.SMTP_USER))
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text or "Tu cliente de correo no admite HTML.")
    msg.add_alternative(html, subtype="html")

    if settings.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(
            settings.SMTP_HOST, settings.SMTP_PORT, timeout=25, context=ssl.create_default_context()
        ) as server:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=25) as server:
        server.ehlo()
        if settings.SMTP_USE_TLS:
            server.starttls(context=ssl.create_default_context())
            server.ehlo()
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


async def send_email(to: str, subject: str, html: str, text: str | None = None) -> None:
    """Envía un correo sin bloquear el event loop."""
    await asyncio.to_thread(_send_sync, to, subject, html, text)


def welcome_email(first_name: str) -> tuple[str, str]:
    name = first_name.strip() or "hola"
    subject = "Bienvenido a NTT Health & Sport"
    html = f"""
    <div style="font-family:Inter,Arial,sans-serif;background:#0b1220;padding:32px;color:#e2e8f0">
      <div style="max-width:560px;margin:0 auto;background:#111a2e;border:1px solid #1e293b;border-radius:16px;padding:28px">
        <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#22d3ee;font-weight:700;margin:0 0 12px">
          NTT Health &amp; Sport
        </p>
        <h1 style="margin:0 0 12px;font-size:22px;color:#f8fafc">Hola, {name}</h1>
        <p style="margin:0 0 12px;line-height:1.6;color:#cbd5e1">
          Tu cuenta ya está creada en la plataforma de entrenamiento. Desde el panel podrás
          consultar tus entrenamientos, la carga, el sueño y tu seguimiento diario.
        </p>
        <p style="margin:0;line-height:1.6;color:#cbd5e1">
          Si tienes cualquier duda, responde a este correo.
        </p>
      </div>
    </div>
    """
    return subject, html
