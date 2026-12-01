from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr

from app.core.config import settings
from app.core.deps import AdminUser
from app.shared.mailer import MailNotConfigured, is_configured, send_email, welcome_email
from app.shared.schemas import ok

router = APIRouter(prefix="/notifications", tags=["notifications"])


class TestEmailIn(BaseModel):
    to: EmailStr
    first_name: str = ""


@router.get("/email/status")
async def email_status(_: AdminUser):
    return ok(
        {
            "configured": is_configured(),
            "host": settings.SMTP_HOST,
            "port": settings.SMTP_PORT,
            "user": settings.SMTP_USER,
            "from": settings.SMTP_FROM or settings.SMTP_USER,
            "from_name": settings.SMTP_FROM_NAME,
            "tls": settings.SMTP_USE_TLS,
        }
    )


@router.post("/email/test")
async def email_test(body: TestEmailIn, _: AdminUser):
    subject, html = welcome_email(body.first_name)
    try:
        await send_email(str(body.to), f"Prueba · {subject}", html)
    except MailNotConfigured as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:  # SMTP auth/connection errors
        raise HTTPException(status_code=502, detail=f"No se pudo enviar: {exc}")
    return ok({"sent": True, "to": str(body.to)})
