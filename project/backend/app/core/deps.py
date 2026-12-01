from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import decode_token
from app.core.config import settings
from app.core.database import get_db

bearer = HTTPBearer()
optional_bearer = HTTPBearer(auto_error=False)


async def get_current_user_payload(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
) -> dict:
    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    return payload


async def require_admin(payload: Annotated[dict, Depends(get_current_user_payload)]) -> dict:
    if payload.get("role") != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return payload


async def require_academy_ingest_api_key(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(optional_bearer)],
    x_academy_api_key: Annotated[str | None, Header(alias="X-Academy-Api-Key")] = None,
) -> str:
    configured_key = settings.ACADEMY_INGEST_API_KEY.strip()
    if not configured_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Academy ingest API key not configured",
        )

    bearer_key = None
    if credentials and credentials.scheme.lower() == "bearer":
        bearer_key = credentials.credentials

    provided_key = (x_academy_api_key or bearer_key or "").strip()
    if provided_key != configured_key:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid academy ingest API key")

    return provided_key


# Convenience type aliases
CurrentUser = Annotated[dict, Depends(get_current_user_payload)]
AdminUser = Annotated[dict, Depends(require_admin)]
AcademyIngestKey = Annotated[str, Depends(require_academy_ingest_api_key)]
DB = Annotated[AsyncSession, Depends(get_db)]
