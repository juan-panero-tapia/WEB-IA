"""Integración TrainingPeaks: OAuth2 + normalización de workouts.

Diseño degradado: sin TP_CLIENT_ID/TP_CLIENT_SECRET toda la API responde 503
("TrainingPeaks no configurado") y sin tokens del usuario responde 400
("Conecta TrainingPeaks primero"). Nada de esto afecta al resto de la app.

Los tokens se cifran con ``app.modules.integrations.crypto`` (Fernet derivado
de SECRET_KEY), igual que el resto de credenciales de integraciones.
"""

from datetime import UTC, date, datetime, timedelta
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException, status
from jose import JWTError, jwt
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.integrations.crypto import decrypt, encrypt
from app.modules.trainingpeaks.models import TrainingPeaksToken, TrainingPeaksWorkout

STATE_TTL_MINUTES = 15
HTTP_TIMEOUT = httpx.Timeout(20.0)


# ── Helpers de configuración / cifrado ────────────────────────────────────────

def require_configured() -> None:
    if not settings.tp_configured:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "TrainingPeaks no configurado: faltan TP_CLIENT_ID y/o TP_CLIENT_SECRET",
        )


def _enc(value: str | None) -> str | None:
    return encrypt({"value": value}) if value else None


def _dec(value: str | None) -> str | None:
    if not value:
        return None
    return decrypt(value).get("value")


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


# ── State firmado (user_id) ───────────────────────────────────────────────────

def make_state(user_id: int) -> str:
    payload = {
        "sub": str(user_id),
        "type": "tp_oauth_state",
        "exp": datetime.now(UTC) + timedelta(minutes=STATE_TTL_MINUTES),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def parse_state(state: str) -> int:
    try:
        payload = jwt.decode(state, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "State de OAuth inválido o caducado")
    if payload.get("type") != "tp_oauth_state" or not payload.get("sub"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "State de OAuth inválido")
    return int(payload["sub"])


# ── Estado de la integración ──────────────────────────────────────────────────

async def get_status(db: AsyncSession, user_id: int) -> dict:
    token = await db.scalar(
        select(TrainingPeaksToken).where(TrainingPeaksToken.user_id == user_id)
    )
    last_sync = await db.scalar(
        select(func.max(TrainingPeaksWorkout.synced_at)).where(
            TrainingPeaksWorkout.user_id == user_id
        )
    )
    return {
        "configured": settings.tp_configured,
        "connected": token is not None,
        "expires_at": _iso(token.expires_at) if token else None,
        "last_sync": _iso(last_sync),
    }


async def get_token_row(db: AsyncSession, user_id: int) -> TrainingPeaksToken | None:
    return await db.scalar(
        select(TrainingPeaksToken).where(TrainingPeaksToken.user_id == user_id)
    )


# ── OAuth2 ────────────────────────────────────────────────────────────────────

def build_authorize_url(user_id: int) -> str:
    require_configured()
    params = {
        "client_id": settings.TP_CLIENT_ID,
        "redirect_uri": settings.TP_REDIRECT_URI,
        "response_type": "code",
        "scope": settings.TP_SCOPES,
        "state": make_state(user_id),
    }
    return f"{settings.TP_AUTH_URL}?{urlencode(params)}"


async def _post_token(data: dict) -> dict:
    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT) as client:
        resp = await client.post(
            settings.TP_TOKEN_URL,
            data=data,
            headers={"Accept": "application/json"},
        )
    if resp.status_code >= 400:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"TrainingPeaks rechazó la autenticación (HTTP {resp.status_code})",
        )
    body = resp.json()
    if not body.get("access_token"):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "TrainingPeaks no devolvió access_token",
        )
    return body


async def _save_tokens(db: AsyncSession, user_id: int, body: dict) -> None:
    expires_in = body.get("expires_in")
    try:
        expires_at = datetime.now(UTC) + timedelta(seconds=int(expires_in or 3600))
    except (TypeError, ValueError):
        expires_at = datetime.now(UTC) + timedelta(hours=1)

    row = await get_token_row(db, user_id)
    if row is None:
        row = TrainingPeaksToken(user_id=user_id, access_token="")
        db.add(row)

    row.access_token = _enc(body["access_token"]) or ""
    # En refresh TP puede no rotar el refresh_token: conserva el anterior.
    new_refresh = body.get("refresh_token")
    if new_refresh:
        row.refresh_token = _enc(new_refresh)
    row.expires_at = expires_at
    row.scope = (body.get("scope") or settings.TP_SCOPES)[:500]
    await db.commit()


async def exchange_code(db: AsyncSession, code: str, state: str) -> int:
    """Intercambia el code por tokens, los guarda y devuelve el user_id."""
    require_configured()
    user_id = parse_state(state)
    body = await _post_token(
        {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": settings.TP_REDIRECT_URI,
            "client_id": settings.TP_CLIENT_ID,
            "client_secret": settings.TP_CLIENT_SECRET,
        }
    )
    await _save_tokens(db, user_id, body)
    return user_id


async def refresh_if_needed(db: AsyncSession, user_id: int) -> str:
    """Devuelve un access_token válido, refrescándolo si caduca en <60 s."""
    require_configured()
    row = await get_token_row(db, user_id)
    if row is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Conecta TrainingPeaks primero")

    now = datetime.now(UTC)
    if row.expires_at and row.expires_at > now + timedelta(seconds=60):
        token = _dec(row.access_token)
        if token:
            return token

    refresh = _dec(row.refresh_token)
    if not refresh:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Sesión de TrainingPeaks caducada: vuelve a conectar la integración",
        )

    body = await _post_token(
        {
            "grant_type": "refresh_token",
            "refresh_token": refresh,
            "client_id": settings.TP_CLIENT_ID,
            "client_secret": settings.TP_CLIENT_SECRET,
        }
    )
    await _save_tokens(db, user_id, body)
    token = _dec((await get_token_row(db, user_id)).access_token)
    if not token:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "No se pudo renovar el token de TrainingPeaks"
        )
    return token


# ── Normalización ─────────────────────────────────────────────────────────────

def _first(item: dict, *keys):
    for key in keys:
        value = item.get(key)
        if value not in (None, ""):
            return value
    return None


def _num(value) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _seconds(value) -> int | None:
    """Acepta segundos numéricos o cadenas "hh:mm:ss"."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, str) and ":" in value:
        try:
            parts = [int(p) for p in value.split(":")]
        except ValueError:
            return None
        total = 0
        for part in parts:
            total = total * 60 + part
        return total
    number = _num(value)
    if number is None or number < 0:
        return None
    return int(round(number))


def _parse_date(value) -> date | None:
    if value is None:
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        stamp = float(value)
        if stamp > 1e12:  # milisegundos
            stamp /= 1000
        try:
            return datetime.fromtimestamp(stamp, UTC).date()
        except (OverflowError, OSError, ValueError):
            return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _start_time(raw: dict | None) -> str | None:
    """Hora de inicio (HH:MM) si TrainingPeaks la incluye en el payload."""
    if not isinstance(raw, dict):
        return None
    value = _first(raw, "startTime", "start_time", "startDateTime")
    if isinstance(value, str) and "T" in value and len(value) >= 16:
        return value[11:16]
    return None


def _kind_of(item: dict, fallback: str) -> str:
    completed = item.get("completed")
    if isinstance(completed, bool):
        return "completed" if completed else "planned"
    wt = str(_first(item, "workoutType", "type", "status") or "").lower()
    if wt in ("completed", "done", "actual", "activity"):
        return "completed"
    if wt in ("planned", "scheduled", "plan"):
        return "planned"
    return fallback


def normalize_workout(item: dict, workout_type: str) -> dict | None:
    """Mapea un workout crudo de TP a columnas de trainingpeaks_workouts.

    Campos ausentes quedan en None: la normalización nunca rompe el sync.
    """
    tp_id = _first(item, "id", "workoutId", "workout_id")
    workout_date = _parse_date(
        _first(item, "workoutDay", "date", "startTime", "start_date", "workoutDate")
    )
    if tp_id is None or workout_date is None:
        return None

    duration = _seconds(
        _first(
            item,
            "durationSeconds",
            "duration",
            "totalTime",
            "totalTimePlanned",
            "movingTime",
            "time",
        )
    )
    tss = _num(
        _first(
            item,
            "tss",
            "tssPlanned",
            "trainingStressScore",
            "trainingStressScorePlanned",
            "stressScore",
        )
    )
    zones = _first(
        item,
        "zoneSummary",
        "zones",
        "powerZones",
        "zoneBreakdown",
        "powerZoneSummary",
    )
    structure = _first(item, "structure", "workoutStructure", "blocks", "steps")
    sport_raw = _first(item, "sport", "workoutSport", "activityType", "sportType")

    return {
        "tp_workout_id": str(tp_id)[:64],
        "date": workout_date,
        "title": (str(_first(item, "title", "name") or "") or None),
        "sport": str(sport_raw)[:50] if sport_raw else None,
        "workout_type": workout_type,
        "duration_seconds": duration,
        "tss": tss,
        "zone_summary": zones if isinstance(zones, dict) else None,
        "structure": structure if isinstance(structure, dict) else None,
        "raw": item,
    }


# ── API de TrainingPeaks ──────────────────────────────────────────────────────

def _as_items(payload) -> list[dict]:
    if isinstance(payload, list):
        return [i for i in payload if isinstance(i, dict)]
    if isinstance(payload, dict):
        for key in ("workouts", "items", "data", "results"):
            value = payload.get(key)
            if isinstance(value, list):
                return [i for i in value if isinstance(i, dict)]
        return [payload]
    return []


async def _resolve_athlete_id(client: httpx.AsyncClient, token: str) -> str | None:
    resp = await client.get(
        f"{settings.TP_API_BASE.rstrip('/')}/v1/me",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
    )
    if resp.status_code != 200:
        return None
    data = resp.json()
    if isinstance(data, list):
        data = data[0] if data else {}
    if not isinstance(data, dict):
        return None
    for key in ("athleteId", "athlete_id", "userId", "id"):
        if data.get(key) is not None:
            return str(data[key])
    return None


def _paths(athlete_id: str | None, kind: str) -> list[str]:
    if athlete_id:
        return [
            f"/v1/athletes/{athlete_id}/workouts/{kind}",
            f"/v1/athletes/{athlete_id}/workouts",
        ]
    return [f"/v1/workouts/{kind}", "/v1/workouts"]


async def _fetch_workouts(
    client: httpx.AsyncClient, token: str, athlete_id: str | None, kind: str, start: date, end: date
) -> list[dict]:
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    params = {"startDate": start.isoformat(), "endDate": end.isoformat()}
    base = settings.TP_API_BASE.rstrip("/")
    last_status: int | None = None

    for path in _paths(athlete_id, kind):
        resp = await client.get(base + path, params=params, headers=headers)
        if resp.status_code in (401, 403):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "TrainingPeaks rechazó la petición: vuelve a conectar la integración",
            )
        if resp.status_code != 200:
            last_status = resp.status_code
            continue
        items = _as_items(resp.json())
        if path.endswith(kind):
            return items
        # Endpoint genérico: mezcla planificados y completados → filtra por tipo.
        return [i for i in items if _kind_of(i, kind) == kind]

    if last_status is not None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"La API de TrainingPeaks respondió HTTP {last_status} al pedir workouts",
        )
    return []


async def sync_workouts(
    db: AsyncSession, user_id: int, days_back: int = 30, days_ahead: int = 30
) -> dict:
    require_configured()
    token = await refresh_if_needed(db, user_id)

    today = datetime.now(UTC).date()
    start = today - timedelta(days=days_back)
    end = today + timedelta(days=days_ahead)

    async with httpx.AsyncClient(timeout=HTTP_TIMEOUT) as client:
        athlete_id = await _resolve_athlete_id(client, token)
        planned = await _fetch_workouts(client, token, athlete_id, "planned", start, end)
        completed = await _fetch_workouts(client, token, athlete_id, "completed", start, end)

    existing = {
        (row.tp_workout_id, row.workout_type): row
        for row in (
            await db.scalars(
                select(TrainingPeaksWorkout).where(TrainingPeaksWorkout.user_id == user_id)
            )
        ).all()
    }

    counts = {"planned": 0, "completed": 0, "updated": 0}
    now = datetime.now(UTC)

    for kind, items in (("planned", planned), ("completed", completed)):
        for item in items:
            data = normalize_workout(item, _kind_of(item, kind))
            if data is None:
                continue
            if data["workout_type"] != kind:
                continue
            key = (data["tp_workout_id"], kind)
            row = existing.get(key)
            if row is None:
                row = TrainingPeaksWorkout(user_id=user_id, **data, synced_at=now)
                db.add(row)
                existing[key] = row
            else:
                for field, value in data.items():
                    setattr(row, field, value)
                row.synced_at = now
                counts["updated"] += 1
            counts[kind] += 1

    await db.commit()
    return counts


# ── Calendario / desconexión ──────────────────────────────────────────────────

async def get_calendar(
    db: AsyncSession, user_id: int, start: date, end: date
) -> list[dict]:
    if await get_token_row(db, user_id) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Conecta TrainingPeaks primero")
    rows = (
        await db.scalars(
            select(TrainingPeaksWorkout)
            .where(
                TrainingPeaksWorkout.user_id == user_id,
                TrainingPeaksWorkout.date >= start,
                TrainingPeaksWorkout.date <= end,
            )
            .order_by(TrainingPeaksWorkout.date, TrainingPeaksWorkout.id)
        )
    ).all()
    return [
        {
            "id": row.id,
            "date": row.date.isoformat(),
            "start_time": _start_time(row.raw),
            "title": row.title,
            "sport": row.sport,
            "duration_seconds": row.duration_seconds,
            "tss": float(row.tss) if row.tss is not None else None,
            "zones": row.zone_summary,
            "structure": row.structure,
            "workout_type": row.workout_type,
        }
        for row in rows
    ]


async def disconnect(db: AsyncSession, user_id: int) -> None:
    await db.execute(
        delete(TrainingPeaksWorkout).where(TrainingPeaksWorkout.user_id == user_id)
    )
    await db.execute(
        delete(TrainingPeaksToken).where(TrainingPeaksToken.user_id == user_id)
    )
    await db.commit()
