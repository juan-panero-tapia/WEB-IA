from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import decode_token
from app.core.config import settings
from app.core.database import get_db
from app.modules.athletes.models import CoachAthlete

bearer = HTTPBearer()

# Roles con lectura global de atletas.
READ_ALL_ROLES = ("admin",)
# Roles que pueden escribir entrenamientos (propios o de sus atletas).
WORKOUT_WRITE_ROLES = ("admin", "self_coached", "coach")


async def get_current_user_payload(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
) -> dict:
    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    return payload


def require_roles(*roles: str):
    """Dependencia que exige uno de los roles indicados."""

    async def _dependency(
        payload: Annotated[dict, Depends(get_current_user_payload)],
    ) -> dict:
        if payload.get("role") not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requiere uno de los roles: {', '.join(roles)}",
            )
        return payload

    return _dependency


async def require_admin(payload: Annotated[dict, Depends(get_current_user_payload)]) -> dict:
    if payload.get("role") != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return payload


async def require_documents_access(
    payload: Annotated[dict, Depends(get_current_user_payload)],
) -> dict:
    """Biblioteca de PDFs: admin + lista blanca (material con copyright)."""
    if payload.get("role") == "admin":
        return payload
    allowed = {
        int(x) for x in settings.ACADEMY_DOCS_ALLOWED_USER_IDS.split(",") if x.strip().isdigit()
    }
    if int(payload.get("sub", 0)) in allowed:
        return payload
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="La biblioteca de documentos está restringida",
    )


async def require_coach(payload: Annotated[dict, Depends(get_current_user_payload)]) -> dict:
    # Los administradores también pueden usar la vista de entrenador.
    if payload.get("role") not in ("coach", "admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coach access required")
    return payload


# ── Autorización por atleta ────────────────────────────────────────────────────


async def _is_assigned_coach(db: AsyncSession, coach_id: int, athlete_id: int) -> bool:
    assignment = await db.scalar(
        select(CoachAthlete.id).where(
            CoachAthlete.coach_id == coach_id,
            CoachAthlete.athlete_id == athlete_id,
        )
    )
    return assignment is not None


async def can_read_athlete(payload: dict, athlete_id: int, db: AsyncSession) -> bool:
    """admin → todos; coach → asignados; athlete/self_coached/analyst → él mismo."""
    role = payload.get("role")
    user_id = int(payload.get("sub", 0))

    if role in READ_ALL_ROLES:
        return True
    if athlete_id == user_id:
        return True
    if role == "coach":
        return await _is_assigned_coach(db, user_id, athlete_id)
    return False


async def ensure_athlete_read(payload: dict, athlete_id: int, db: AsyncSession) -> None:
    """Permite leer datos de un atleta solo a: admin, el propio atleta/autoentrenado/
    analista, o un coach asignado. Los coaches son lectura; la escritura se valida aparte."""
    if await can_read_athlete(payload, athlete_id, db):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="No access to this athlete's data",
    )


def can_manage_workouts(payload: dict) -> bool:
    """admin, self_coached y coach pueden escribir entrenamientos."""
    return payload.get("role") in WORKOUT_WRITE_ROLES


async def ensure_workout_write(payload: dict, athlete_id: int, db: AsyncSession) -> None:
    """Escritura de entrenamientos: admin · self_coached(propios) · coach(asignados)."""
    role = payload.get("role")
    user_id = int(payload.get("sub", 0))

    if role == "admin":
        return
    if role == "self_coached" and athlete_id == user_id:
        return
    if role == "coach" and await _is_assigned_coach(db, user_id, athlete_id):
        return

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="No puedes crear o modificar entrenamientos para este atleta",
    )


async def ensure_coach_of_athlete(payload: dict, athlete_id: int, db: AsyncSession) -> None:
    """admin o entrenador asignado (para prescribir a un atleta)."""
    role = payload.get("role")
    if role == "admin":
        return
    if role == "coach" and await _is_assigned_coach(db, int(payload.get("sub", 0)), athlete_id):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="No puedes prescribir entrenamientos a este atleta",
    )


# Convenience type aliases
CurrentUser = Annotated[dict, Depends(get_current_user_payload)]
AdminUser = Annotated[dict, Depends(require_admin)]
DocumentUser = Annotated[dict, Depends(require_documents_access)]
CoachUser = Annotated[dict, Depends(require_coach)]
DB = Annotated[AsyncSession, Depends(get_db)]
