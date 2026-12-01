"""
Integration service layer.

All credential secrets flow through crypto.encrypt/decrypt — they never appear
in API responses. The only things the API surfaces are status flags:
is_configured, verification_status, last_verified_at.
"""
import logging
import asyncio
import csv
import gzip
import hashlib
import importlib.util
import io
import math
import shutil
import sys
import tempfile
import zipfile
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from types import ModuleType
from typing import Any
from xml.etree import ElementTree as ET

logger = logging.getLogger(__name__)

import app.modules.auth.models  # noqa: F401 - ensure users table is registered for FK resolution
from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.athletes.models import AthleteProfile
from app.modules.integrations import crypto, garmin as garmin_client, intervals as intervals_client
from app.modules.integrations import instagram as instagram_client
from app.modules.integrations import repository
from app.modules.integrations.models import ActivityRecord, ActivityStream
from app.modules.integrations.schemas import SyncConfigUpdate
from app.modules.integrations.workout_steps import (
    estimate_duration_seconds,
    parse_workout_steps,
)

UTC = timezone.utc
_DEFAULT_LOOKBACK_DAYS = 90
_INDOOR_CYCLING_TYPES = {
    "virtualride",
    "virtual_ride",
    "virtualcycling",
    "virtual_cycling",
    "indoor_cycling",
    "indoorride",
    "indoor_ride",
}


def _apply_outdoor_cycling_override(user_id: int, row: dict[str, Any]) -> dict[str, Any]:
    """Store indoor-labelled rides as outdoor for configured athletes.

    Some Garmin devices keep an indoor activity profile selected even when the
    athlete rides outside.  The source then reports ``indoor_cycling`` /
    ``VirtualRide`` and ``trainer=true``.  For the configured users we keep a
    trace of the original type but expose the activity as a normal outdoor ride.
    """
    if user_id not in settings.outdoor_cycling_user_ids:
        return row
    current = str(row.get("activity_type") or "").strip()
    if current.lower() not in _INDOOR_CYCLING_TYPES:
        return row
    raw = dict(row.get("raw_data") or {})
    raw["original_activity_type"] = current
    raw["trainer"] = False
    raw["type"] = "Ride"
    return {**row, "activity_type": "Ride", "raw_data": raw}
_BUFFER_DAYS = 3  # overlap window on incremental syncs to catch late-arriving data
_STREAM_LOOKBACK_DAYS = 60  # fetch streams only for activities within this window
_SOURCE_PRIORITY = {
    "intervals_icu": 30,
    "garmin": 20,
    "garmin_file": 10,
}
_GARMIN_FILE_SOURCE = "garmin_file"
_GARMIN_EXTRACTOR_MODULE: ModuleType | None = None
_IMPORT_JOB_PROGRESS: dict[int, dict[str, Any]] = {}
_TCX_NS = "http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"
_XSI_NS = "http://www.w3.org/2001/XMLSchema-instance"
_ACTIVITY_EXT_NS = "http://www.garmin.com/xmlschemas/ActivityExtension/v2"

ET.register_namespace("", _TCX_NS)
ET.register_namespace("xsi", _XSI_NS)
ET.register_namespace("ae", _ACTIVITY_EXT_NS)


# ── Credentials ────────────────────────────────────────────────────────────────

async def get_credentials(db: AsyncSession, user_id: int) -> list[dict]:
    rows = await repository.list_credentials(db, user_id)
    existing = {r.service: r for r in rows}
    result = []
    for svc in ("garmin", "intervals_icu", "instagram"):
        row = existing.get(svc)
        result.append(
            {
                "service": svc,
                "is_configured": row.is_configured if row else False,
                "verification_status": row.verification_status if row else "unchecked",
                "verification_message": row.verification_message if row else None,
                "last_verified_at": row.last_verified_at if row else None,
            }
        )
    return result


async def save_garmin_credentials(
    db: AsyncSession, user_id: int, email: str, password: str
) -> None:
    data = {"email": email, "password": password, "garmin_token": None}
    await repository.save_credential(db, user_id, "garmin", crypto.encrypt(data))


async def save_intervals_credentials(
    db: AsyncSession, user_id: int, athlete_id: str, api_key: str
) -> None:
    data = {"athlete_id": athlete_id, "api_key": api_key}
    await repository.save_credential(db, user_id, "intervals_icu", crypto.encrypt(data))


async def verify_garmin(db: AsyncSession, user_id: int) -> "str | dict":
    """
    Verify Garmin credentials.

    Returns "ok" on success.
    Returns {"mfa_required": True, "session_id": "..."} when Garmin requires a
    two-factor code — the caller should present an OTP input and then call
    complete_garmin_mfa().
    Raises HTTPException on configuration or authentication errors.
    """
    cred = await repository.get_credential(db, user_id, "garmin")
    if not cred or not cred.is_configured:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Garmin credentials not configured")
    try:
        data = crypto.decrypt(cred.encrypted_data)
        _, updated_data = garmin_client.login_start(data)
        encrypted = crypto.encrypt(updated_data)
        await repository.update_credential_verification(
            db, user_id, "garmin",
            status="ok",
            message="Connection verified successfully",
            encrypted_data=encrypted,
        )
        return "ok"
    except garmin_client.GarminMFARequired as exc:
        # MFA challenge received — let the client provide the code
        return {"mfa_required": True, "session_id": exc.session_id}
    except Exception as exc:
        msg = str(exc) or type(exc).__name__
        await repository.update_credential_verification(
            db, user_id, "garmin", status="error", message=msg
        )
        raise HTTPException(status.HTTP_400_BAD_REQUEST, msg)


async def complete_garmin_mfa(
    db: AsyncSession, user_id: int, session_id: str, code: str
) -> str:
    """
    Complete a pending Garmin MFA login by supplying the OTP code.

    Sends the code to the background thread waiting in login_start(), waits for
    the Garmin login to finish, persists the refreshed OAuth token, and updates
    the credential status to "ok".
    """
    cred = await repository.get_credential(db, user_id, "garmin")
    if not cred or not cred.is_configured:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Garmin credentials not configured")
    try:
        _, updated_data = garmin_client.login_complete_mfa(session_id, code)
        encrypted = crypto.encrypt(updated_data)
        await repository.update_credential_verification(
            db, user_id, "garmin",
            status="ok",
            message="Connection verified successfully",
            encrypted_data=encrypted,
        )
        return "ok"
    except Exception as exc:
        msg = str(exc) or type(exc).__name__
        await repository.update_credential_verification(
            db, user_id, "garmin", status="error", message=msg
        )
        raise HTTPException(status.HTTP_400_BAD_REQUEST, msg)


async def save_instagram_credentials(
    db: AsyncSession, user_id: int, email: str, password: str | None = None,
    session_data: dict | None = None,
) -> None:
    data: dict = {"email": email}
    if password is not None:
        data["password"] = password
    if session_data is not None:
        data["session"] = session_data
    await repository.save_credential(db, user_id, "instagram", crypto.encrypt(data))


async def verify_instagram(db: AsyncSession, user_id: int) -> str:
    cred = await repository.get_credential(db, user_id, "instagram")
    if not cred or not cred.is_configured:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram credentials not configured")
    try:
        data = crypto.decrypt(cred.encrypted_data)
        email = data.get("email")
        if not email:
            raise ValueError("Incomplete Instagram credentials")

        if not instagram_client.is_available():
            await repository.update_credential_verification(
                db, user_id, "instagram",
                status="ok",
                message="Credentials stored (instagrapi unavailable for login test)",
            )
            return "ok"

        session_data = data.get("session")
        if not session_data:
            raise ValueError(
                "No Instagram session stored. Upload session data via the "
                "session endpoint, then verify again."
            )

        loop = asyncio.get_running_loop()
        client, refreshed = await loop.run_in_executor(
            None,
            lambda: instagram_client.build_from_session(email, session_data),
        )

        # Persist refreshed session
        if refreshed != session_data:
            new_data = {**data, "session": refreshed}
            await repository.save_credential(
                db, user_id, "instagram", crypto.encrypt(new_data)
            )

        await repository.update_credential_verification(
            db, user_id, "instagram",
            status="ok",
            message="Session verified successfully",
        )
        return "ok"
    except Exception as exc:
        msg = str(exc) or type(exc).__name__
        await repository.update_credential_verification(
            db, user_id, "instagram", status="error", message=msg
        )
        raise HTTPException(status.HTTP_400_BAD_REQUEST, msg)


async def get_instagram_client_for_user(db: AsyncSession, user_id: int):
    """Return an authenticated instagrapi Client for *user_id*, or ``None``.

    Uses session-only auth (no password login). Silently returns ``None`` when
    instagrapi is not installed, no session is stored, or the session is expired.
    """
    if not instagram_client.is_available():
        return None

    cred = await repository.get_credential(db, user_id, "instagram")
    if not cred or not cred.is_configured:
        return None
    try:
        data = crypto.decrypt(cred.encrypted_data)
        email = data.get("email")
        session_data = data.get("session")
        if not email or not session_data:
            return None

        loop = asyncio.get_running_loop()
        client, refreshed = await loop.run_in_executor(
            None,
            lambda: instagram_client.build_from_session(email, session_data),
        )

        if refreshed != session_data:
            new_data = {**data, "session": refreshed}
            await repository.save_credential(
                db, user_id, "instagram", crypto.encrypt(new_data)
            )

        return client
    except Exception as exc:
        logger.warning("Instagram client unavailable for user %s: %s", user_id, exc)
        return None


async def verify_intervals(db: AsyncSession, user_id: int) -> str:
    cred = await repository.get_credential(db, user_id, "intervals_icu")
    if not cred or not cred.is_configured:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Intervals.icu credentials not configured")
    try:
        data = crypto.decrypt(cred.encrypted_data)
        intervals_client.verify(data["athlete_id"], data["api_key"])
        await repository.update_credential_verification(
            db, user_id, "intervals_icu",
            status="ok",
            message="Connection verified successfully",
        )
        return "ok"
    except Exception as exc:
        msg = str(exc) or type(exc).__name__
        await repository.update_credential_verification(
            db, user_id, "intervals_icu", status="error", message=msg
        )
        raise HTTPException(status.HTTP_400_BAD_REQUEST, msg)


# ── Sync config ────────────────────────────────────────────────────────────────

async def get_sync_config(db: AsyncSession, user_id: int):
    return await repository.get_or_create_sync_config(db, user_id)


async def update_sync_config(
    db: AsyncSession, user_id: int, body: SyncConfigUpdate
):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    return await repository.update_sync_config(db, user_id, data)


# ── Rate limit ─────────────────────────────────────────────────────────────────

async def check_rate_limit(db: AsyncSession, user_id: int) -> None:
    config = await repository.get_or_create_sync_config(db, user_id)

    if config.last_intervals_sync_at or config.last_garmin_sync_at:
        last = max(
            t for t in (config.last_intervals_sync_at, config.last_garmin_sync_at) if t
        )
        elapsed = (datetime.now(UTC) - last).total_seconds()
        if elapsed < config.cooldown_seconds:
            wait = int(config.cooldown_seconds - elapsed)
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                f"Rate limited: please wait {wait}s before syncing again",
            )

    recent = await repository.count_recent_jobs(db, user_id, hours=1)
    if recent >= config.max_syncs_per_hour:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Hourly sync limit ({config.max_syncs_per_hour}) reached — try again later",
        )


async def get_scheduled_workouts(
    db: AsyncSession, user_id: int, days_ahead: int = 60
) -> list[dict]:
    """
    Fetch upcoming scheduled workouts from Garmin Connect calendar.
    Returns an empty list (not an error) if Garmin is not configured or the
    calendar endpoint is unavailable.
    """
    cred = await repository.get_credential(db, user_id, "garmin")
    if not cred or not cred.is_configured:
        return []

    try:
        data = crypto.decrypt(cred.encrypted_data)
        api, updated_data = garmin_client.login(data)

        workouts = garmin_client.fetch_scheduled_workouts(api, days_ahead)

        # Persist refreshed OAuth token, but do not fail the endpoint if this
        # bookkeeping step breaks. The user should still receive calendar data.
        try:
            encrypted = crypto.encrypt(updated_data)
            await repository.update_credential_verification(
                db, user_id, "garmin",
                status=cred.verification_status,
                message=cred.verification_message,
                encrypted_data=encrypted,
            )
        except Exception:
            pass

        return await _annotate_scheduled_workouts(db, user_id, workouts)
    except Exception:
        return []


async def _annotate_scheduled_workouts(
    db: AsyncSession, user_id: int, workouts: list[dict]
) -> list[dict]:
    """Añade planned_tss y aplica los overrides locales (oculto/movido).

    El calendario de Garmin no se puede desprogramar de forma fiable por API,
    así que "borrar" y "mover" se guardan en `scheduled_workout_overrides`.
    Aquí se descarta la fecha original y, si Garmin aún no devuelve la nueva
    fecha, se sintetiza la entrada movida con los metadatos locales.
    """
    planned_map = await repository.get_planned_tss_map(db, user_id)
    overrides = await repository.list_schedule_overrides(db, user_id)
    today = date.today()

    hidden = {
        (o.garmin_workout_id, o.original_date)
        for o in overrides
        if o.hidden
    }

    result: list[dict] = []
    seen: set[tuple[str, date]] = set()

    for w in workouts:
        raw_date = w.get("date")
        try:
            item_date = (
                raw_date if isinstance(raw_date, date) else date.fromisoformat(str(raw_date)[:10])
            )
        except ValueError:
            continue
        workout_id = str(w.get("workout_id") or "")
        if workout_id and (workout_id, item_date) in hidden:
            continue
        result.append(
            {
                **w,
                "date": item_date.isoformat(),
                "planned_tss": planned_map.get(workout_id) if workout_id else None,
            }
        )
        seen.add((workout_id, item_date))

    for override in overrides:
        new_date = override.moved_to_date
        if not override.hidden or new_date is None or new_date < today:
            continue
        if (override.garmin_workout_id, new_date) in seen:
            continue
        row = await repository.get_user_garmin_workout(
            db, user_id, override.garmin_workout_id
        )
        if row is None:
            continue
        result.append(
            {
                "date": new_date.isoformat(),
                "title": row.name,
                "item_type": "scheduledworkout",
                "workout_id": row.garmin_workout_id,
                "activity_type": row.sport_type or "cycling",
                "duration_seconds": row.estimated_duration_seconds,
                "distance_meters": None,
                "planned_tss": planned_map.get(row.garmin_workout_id),
            }
        )
        seen.add((override.garmin_workout_id, new_date))

    result.sort(key=lambda item: item["date"])
    return result


# ── Sync orchestration (called from Celery task) ───────────────────────────────

async def sync_intervals(db: AsyncSession, user_id: int, *, lookback_days: int | None = None) -> int:
    cred = await repository.get_credential(db, user_id, "intervals_icu")
    if not cred or not cred.is_configured:
        raise ValueError("Intervals.icu credentials not configured for this user")

    data = crypto.decrypt(cred.encrypted_data)
    athlete_id = data["athlete_id"]
    api_key = data["api_key"]

    config = await repository.get_or_create_sync_config(db, user_id)
    oldest = date.today() - timedelta(days=lookback_days) if lookback_days else _intervals_start(config)
    newest = date.today()

    ftp = intervals_client.fetch_ftp(athlete_id, api_key)

    activities = intervals_client.fetch_activities(athlete_id, api_key, oldest, newest)
    wellness_entries = intervals_client.fetch_wellness(athlete_id, api_key, oldest, newest)

    count = 0
    stream_cutoff = date.today() - timedelta(days=_STREAM_LOOKBACK_DAYS)
    activities_needing_streams: list[tuple[str, dict[str, Any]]] = []

    for act in activities:
        row = _map_intervals_activity(act, ftp)
        if row:
            row = _apply_outdoor_cycling_override(user_id, row)
            await repository.upsert_activity(db, user_id, "intervals_icu", row)
            count += 1
            act_date = row["date"]
            if isinstance(act_date, date) and act_date >= stream_cutoff:
                activities_needing_streams.append((str(row["external_id"]), act))

    from app.modules.wellness.repository import upsert_weight_entry
    for entry in wellness_entries:
        row = _map_wellness(entry)
        if row:
            weight_kg = row.pop("weight_kg", None)
            await repository.upsert_wellness(db, user_id, "intervals_icu", row)
            count += 1
            if weight_kg:
                await upsert_weight_entry(
                    db, user_id, row["date"], weight_kg,
                    source="intervals_icu",
                )

    await db.commit()

    # Fetch per-second streams for recent activities that don't have them yet
    from sqlalchemy import select
    from app.modules.integrations.models import ActivityRecord
    for ext_id, raw_act in activities_needing_streams:
        result = await db.execute(
            select(ActivityRecord).where(
                ActivityRecord.user_id == user_id,
                ActivityRecord.external_id == ext_id,
                ActivityRecord.source == "intervals_icu",
            )
        )
        act_record = result.scalar_one_or_none()
        if act_record and not await repository.has_activity_stream(db, act_record.id):
            try:
                channels = intervals_client.fetch_activity_streams(
                    athlete_id, api_key, ext_id
                )
                if channels:
                    await repository.upsert_activity_stream(
                        db, act_record.id, ext_id, channels
                    )
                    await db.commit()
                    count += 1
            except Exception:
                pass  # stream fetch failure is non-fatal

    await repository.update_sync_config(
        db, user_id, {"last_intervals_sync_at": datetime.now(UTC)}
    )
    return count


async def sync_garmin(db: AsyncSession, user_id: int, *, lookback_days: int | None = None) -> int:
    cred = await repository.get_credential(db, user_id, "garmin")
    if not cred or not cred.is_configured:
        raise ValueError("Garmin credentials not configured for this user")

    data = crypto.decrypt(cred.encrypted_data)
    api, updated_data = garmin_client.login(data)

    encrypted = crypto.encrypt(updated_data)
    await repository.update_credential_verification(
        db, user_id, "garmin",
        status=cred.verification_status,
        message=cred.verification_message,
        encrypted_data=encrypted,
    )

    config = await repository.get_or_create_sync_config(db, user_id)
    oldest = date.today() - timedelta(days=lookback_days) if lookback_days else _garmin_start(config)
    newest = date.today()

    count = 0

    activities = garmin_client.fetch_activities(api, oldest, newest)
    for act in activities:
        act = _apply_outdoor_cycling_override(user_id, act)
        await repository.upsert_activity(db, user_id, "garmin", act)
        count += 1

    sleep_data = garmin_client.fetch_sleep(api, oldest, newest)
    for record in sleep_data:
        await repository.upsert_sleep(db, user_id, "garmin", {k: v for k, v in record.items()})
        count += 1

    from app.modules.wellness.repository import upsert_weight_entry
    weight_data = garmin_client.fetch_body_weight(api, oldest, newest)
    for record in weight_data:
        await upsert_weight_entry(
            db, user_id, record["date"], record["weight_kg"],
            source="garmin",
            muscle_mass_kg=record.get("muscle_mass_kg"),
            water_percentage=record.get("water_percentage"),
            bone_mass_kg=record.get("bone_mass_kg"),
            body_fat_percentage=record.get("body_fat_percentage"),
            visceral_fat=record.get("visceral_fat"),
            bmi=record.get("bmi"),
        )
        count += 1

    await db.commit()
    await repository.update_sync_config(
        db, user_id, {"last_garmin_sync_at": datetime.now(UTC)}
    )
    return count


# ── Direct inline sync (no Celery — for admin manual trigger) ─────────────────

async def sync_inline(
    db: AsyncSession,
    user_id: int,
    triggered_by: int,
    services: list[str] | None = None,
    *,
    lookback_days: int | None = None,
) -> Any:
    """Run sync synchronously in the current async context, without dispatching to Celery.
    Used for admin manual triggers where the Celery worker may not be running.
    Returns the completed SyncJob record.
    """
    configured = {
        row.service
        for row in await repository.list_credentials(db, user_id)
        if row.is_configured
    }
    if not configured:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "No integration credentials configured for this user",
        )
    requested = set(services) if services else configured
    to_sync = list(requested & configured)
    if not to_sync:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "None of the requested services have credentials configured",
        )

    service_label = to_sync[0] if len(to_sync) == 1 else None
    job = await repository.create_sync_job(db, user_id, triggered_by, service_label)
    await repository.update_job_status(db, job.id, "running")

    total = 0
    errors: list[str] = []

    for svc in to_sync:
        try:
            if svc == "intervals_icu":
                count = await sync_intervals(db, user_id, lookback_days=lookback_days)
            elif svc == "garmin":
                count = await sync_garmin(db, user_id, lookback_days=lookback_days)
            elif svc == _GARMIN_FILE_SOURCE:
                result = await import_garmin_file_history(
                    db,
                    user_id,
                    default_garmin_file_manifest_path(),
                    max_years=4,
                    dry_run=False,
                )
                count = int(result["imported"])
            else:
                count = 0
            total += count
        except Exception as exc:
            errors.append(f"{svc}: {exc}")
            try:
                await db.rollback()
            except Exception:
                pass

    try:
        await repository.run_dedup_for_user(db, user_id)
    except Exception as exc:
        errors.append(f"dedup: {exc}")

    try:
        from app.modules.dynamics import service as dynamics_service

        await dynamics_service.refresh_pending_evaluations(db, user_id)
    except Exception as exc:
        errors.append(f"evaluations: {exc}")

    if errors and total == 0:
        await repository.update_job_status(
            db, job.id, "failed",
            records_synced=0,
            error_message="; ".join(errors),
        )
    else:
        await repository.update_job_status(
            db, job.id, "completed",
            records_synced=total,
            error_message="; ".join(errors) if errors else None,
        )

    return await repository.get_sync_job(db, job.id)


# ── Trigger (creates SyncJob + dispatches Celery task) ─────────────────────────

async def trigger_sync(
    db: AsyncSession,
    user_id: int,
    triggered_by: int,
    services: list[str] | None,
    *,
    bypass_rate_limit: bool = False,
    lookback_days: int | None = None,
) -> Any:
    from app.modules.integrations.tasks import sync_athlete_task

    if not bypass_rate_limit:
        await check_rate_limit(db, user_id)

    configured = {
        row.service
        for row in await repository.list_credentials(db, user_id)
        if row.is_configured
    }
    if not configured:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "No integration credentials configured for this user",
        )

    requested = set(services) if services else configured
    to_sync = list(requested & configured)
    if not to_sync:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "None of the requested services have credentials configured",
        )

    service_label = to_sync[0] if len(to_sync) == 1 else None
    job = await repository.create_sync_job(db, user_id, triggered_by, service_label)
    sync_athlete_task.delay(job.id, user_id, to_sync, lookback_days)
    return job


# ── Garmin workout CRUD ────────────────────────────────────────────────────────

def _normalize_garmin_workout(raw: dict) -> dict:
    """Map Garmin Connect workout JSON to our GarminWorkoutOut shape."""
    sport = raw.get("sportType") or {}
    if isinstance(sport, dict):
        sport_key = sport.get("sportTypeKey", "")
    else:
        sport_key = str(sport)

    return {
        "workout_id": str(raw.get("workoutId") or raw.get("workoutUuid") or ""),
        "name": raw.get("workoutName") or "Sin nombre",
        "sport_type": sport_key,
        "estimated_duration_seconds": raw.get("estimatedDurationInSecs"),
        "owner_id": raw.get("ownerId"),
        "raw": raw,
    }


async def _garmin_login_for_user(db: AsyncSession, user_id: int):
    """Helper: decrypt Garmin credentials, log in and persist updated token."""
    cred = await repository.get_credential(db, user_id, "garmin")
    if not cred or not cred.is_configured:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Garmin credentials not configured")

    data = crypto.decrypt(cred.encrypted_data)
    api, updated_data = garmin_client.login(data)

    try:
        encrypted = crypto.encrypt(updated_data)
        await repository.update_credential_verification(
            db, user_id, "garmin",
            status=cred.verification_status,
            message=cred.verification_message,
            encrypted_data=encrypted,
        )
    except Exception:
        pass
    return api


async def create_garmin_workout(db: AsyncSession, user_id: int, workout: dict) -> dict:
    """Create a structured workout in Garmin Connect, persist to local DB, and return it normalized."""
    api = await _garmin_login_for_user(db, user_id)
    try:
        raw = garmin_client.create_workout(api, workout)
    except Exception as exc:
        logger.error("create_garmin_workout failed for user %s: %s", user_id, exc)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    normalized = _normalize_garmin_workout(raw)
    # Persist to local DB so list endpoint only shows our workouts
    try:
        await repository.save_garmin_workout(
            db,
            user_id,
            garmin_workout_id=normalized["workout_id"],
            name=normalized["name"],
            sport_type=normalized.get("sport_type") or "cycling",
            estimated_duration_seconds=normalized.get("estimated_duration_seconds"),
            raw_payload=workout,
        )
    except Exception as exc:
        logger.error("save_garmin_workout to DB failed for user %s: %s", user_id, exc)
        # Non-fatal: workout was already created in Garmin Connect
    return normalized


async def list_garmin_workouts_for_user(
    db: AsyncSession, user_id: int, start: int = 0, limit: int = 50
) -> list[dict]:
    """Return only workouts created by this app (from local DB), not all Garmin workouts."""
    rows = await repository.list_user_garmin_workouts(db, user_id)
    paginated = rows[start : start + limit]
    return [
        {
            "workout_id": row.garmin_workout_id,
            "name": row.name,
            "sport_type": row.sport_type,
            "estimated_duration_seconds": row.estimated_duration_seconds,
            "owner_id": user_id,
            "planned_tss": float(row.planned_tss) if row.planned_tss is not None else None,
            "raw_payload": row.raw_payload,
            "raw": None,
        }
        for row in paginated
    ]


async def update_garmin_workout_for_user(
    db: AsyncSession, user_id: int, workout_id: str, workout: dict
) -> dict:
    api = await _garmin_login_for_user(db, user_id)
    row = await repository.get_user_garmin_workout(db, user_id, workout_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workout not found")

    try:
        raw = garmin_client.update_workout(api, workout_id, workout)
    except Exception as exc:
        logger.error("update_garmin_workout failed for user %s workout %s: %s", user_id, workout_id, exc)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))

    normalized = _normalize_garmin_workout(raw)
    try:
        await repository.save_garmin_workout(
            db,
            user_id,
            garmin_workout_id=normalized["workout_id"],
            name=normalized["name"],
            sport_type=normalized.get("sport_type") or "cycling",
            estimated_duration_seconds=normalized.get("estimated_duration_seconds"),
            raw_payload=workout,
        )
    except Exception as exc:
        logger.error("save updated garmin_workout to DB failed for user %s: %s", user_id, exc)
    normalized["raw_payload"] = workout
    return normalized


async def delete_garmin_workout_for_user(
    db: AsyncSession, user_id: int, workout_id: str
) -> None:
    """Delete a workout from Garmin Connect and remove it from the local DB."""
    api = await _garmin_login_for_user(db, user_id)
    try:
        garmin_client.delete_garmin_workout(api, workout_id)
    except Exception as exc:
        logger.error("delete_garmin_workout failed for user %s workout %s: %s", user_id, workout_id, exc)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    # Remove local tracking record (non-fatal if already absent)
    try:
        await repository.delete_user_garmin_workout(db, user_id, workout_id)
    except Exception as exc:
        logger.error("delete_user_garmin_workout from DB failed for user %s workout %s: %s", user_id, workout_id, exc)


async def schedule_garmin_workout_for_user(
    db: AsyncSession, user_id: int, workout_id: str, scheduled_date: str
) -> dict:
    """
    Schedule a Garmin workout to the user's calendar on scheduled_date.

    The workout will appear on the device after the next Garmin Connect sync.
    Returns the raw schedule response from Garmin.
    """
    api = await _garmin_login_for_user(db, user_id)
    try:
        result = garmin_client.schedule_workout_to_calendar(api, workout_id, scheduled_date)
    except Exception as exc:
        logger.error("schedule_garmin_workout failed for user %s workout %s on %s: %s", user_id, workout_id, scheduled_date, exc)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))
    return result


# ── Calendario único: detalle, TSS planificado, mover/borrar, previsión ───────


def _workout_summary(row, extra: dict | None = None) -> dict:
    return {
        "workout_id": row.garmin_workout_id,
        "name": row.name,
        "sport_type": row.sport_type,
        "estimated_duration_seconds": row.estimated_duration_seconds,
        "owner_id": row.user_id,
        "planned_tss": float(row.planned_tss) if row.planned_tss is not None else None,
        "raw": None,
        **(extra or {}),
    }


async def get_garmin_workout_detail(
    db: AsyncSession, user_id: int, workout_id: str
) -> dict:
    """Detalle serie a serie de un workout programado.

    Primero usa el `raw_payload` local (formato propio o canónico de Garmin).
    Si el workout no está en la tabla local (planes de Garmin), se intenta
    descargar desde Garmin Connect. Si no hay definición, devuelve `steps: []`
    sin romper: el calendario sigue siendo utilizable.
    """
    row = await repository.get_user_garmin_workout(db, user_id, workout_id)
    raw = row.raw_payload if row else None
    name = row.name if row else ""
    sport_type = row.sport_type if row else "cycling"
    duration = row.estimated_duration_seconds if row else None
    planned_tss = (
        float(row.planned_tss) if row and row.planned_tss is not None else None
    )

    if not isinstance(raw, dict):
        try:
            api = await _garmin_login_for_user(db, user_id)
            raw = garmin_client.get_workout(api, workout_id)
            normalized = _normalize_garmin_workout(raw)
            name = name or normalized["name"]
            sport_type = normalized.get("sport_type") or sport_type
            duration = duration or normalized.get("estimated_duration_seconds")
        except Exception as exc:
            logger.info(
                "get_workout_detail: no raw payload for user %s workout %s: %s",
                user_id,
                workout_id,
                exc,
            )
            raw = None

    if row is None and not isinstance(raw, dict):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workout not found")

    steps = parse_workout_steps(raw)
    if duration is None:
        duration = estimate_duration_seconds(steps)

    return {
        "workout_id": workout_id,
        "name": name or "Entrenamiento programado",
        "sport_type": sport_type or "cycling",
        "estimated_duration_seconds": duration,
        "planned_tss": planned_tss,
        "steps": steps,
        "steps_available": bool(steps),
    }


async def set_garmin_workout_planned_tss(
    db: AsyncSession,
    user_id: int,
    workout_id: str,
    planned_tss: float | None,
    name: str | None = None,
) -> dict:
    """Fija (o borra con null) el TSS objetivo de un entrenamiento programado."""
    if not workout_id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Este entrenamiento no tiene workout_id de Garmin; no se puede planificar su TSS",
        )
    row = await repository.set_garmin_workout_planned_tss(
        db, user_id, workout_id, planned_tss, name=name
    )
    return _workout_summary(row)


async def unschedule_workout_for_user(
    db: AsyncSession, user_id: int, workout_id: str, scheduled_date: date
) -> dict:
    """Quita un entrenamiento del calendario.

    Garmin Connect no documenta un endpoint fiable de desprogramación: se
    intenta `DELETE workout-service/schedule/{id}/{date}` y, funcione o no, se
    oculta la entrada en local para que el calendario único quede limpio.
    """
    if not workout_id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Este entrenamiento no tiene workout_id de Garmin; bórralo desde Garmin Connect",
        )

    garmin_removed = False
    try:
        api = await _garmin_login_for_user(db, user_id)
        garmin_client.unschedule_workout_from_calendar(
            api, workout_id, scheduled_date.isoformat()
        )
        garmin_removed = True
    except Exception as exc:
        logger.info(
            "unschedule_workout: Garmin no permitió desprogramar user %s workout %s on %s: %s",
            user_id,
            workout_id,
            scheduled_date,
            exc,
        )

    await repository.upsert_schedule_override(
        db, user_id, workout_id, scheduled_date, hidden=True, moved_to_date=None
    )
    return {
        "workout_id": workout_id,
        "date": scheduled_date.isoformat(),
        "hidden": True,
        "garmin_removed": garmin_removed,
    }


async def move_scheduled_workout_for_user(
    db: AsyncSession,
    user_id: int,
    workout_id: str,
    from_date: date,
    to_date: date,
) -> dict:
    """Mueve un entrenamiento programado a otra fecha.

    Implementación: se programa en la fecha nueva en Garmin y se oculta la
    entrada de la fecha original en local (Garmin no ofrece un "move" atómico).
    Si Garmin rechaza la nueva fecha, no se toca nada y se devuelve 400.
    """
    if not workout_id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Este entrenamiento no tiene workout_id de Garmin; no se puede mover",
        )
    if from_date == to_date:
        return {
            "workout_id": workout_id,
            "from_date": from_date.isoformat(),
            "to_date": to_date.isoformat(),
            "garmin_scheduled": False,
            "local_hidden": False,
        }

    api = await _garmin_login_for_user(db, user_id)
    try:
        garmin_client.schedule_workout_to_calendar(api, workout_id, to_date.isoformat())
    except Exception as exc:
        logger.error(
            "move_scheduled_workout failed for user %s workout %s %s→%s: %s",
            user_id,
            workout_id,
            from_date,
            to_date,
            exc,
        )
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Garmin no permitió programar en la nueva fecha: {exc}",
        )

    # Best-effort: intentar quitar la fecha original en Garmin.
    try:
        garmin_client.unschedule_workout_from_calendar(
            api, workout_id, from_date.isoformat()
        )
    except Exception:
        pass

    await repository.upsert_schedule_override(
        db, user_id, workout_id, from_date, hidden=True, moved_to_date=to_date
    )
    return {
        "workout_id": workout_id,
        "from_date": from_date.isoformat(),
        "to_date": to_date.isoformat(),
        "garmin_scheduled": True,
        "local_hidden": True,
    }


async def get_forecast(db: AsyncSession, user_id: int, days: int = 21) -> list[dict]:
    """Previsión de CTL/ATL/TSB para los próximos `days` días.

    Punto de partida: el último registro de `wellness_records` (form_records)
    con CTL/ATL. Si no existe, se reconstruye desde cero con el TSS real de las
    actividades de los últimos 120 días. Cada día:

        CTL = CTL_ayer + (TSS - CTL_ayer) / 42
        ATL = ATL_ayer + (TSS - ATL_ayer) / 7
        TSB = CTL - ATL

    Para días futuros el TSS es el `planned_tss` de los workouts programados
    (0 si no hay nada planificado).
    """
    from app.modules.form.repository import list_form_records

    today = date.today()
    latest = await list_form_records(db, user_id, limit=1)
    base = latest[0] if latest else None

    if base is not None and base.ctl is not None:
        ctl = float(base.ctl)
        atl = float(base.atl) if base.atl is not None else ctl
        history_start = base.date + timedelta(days=1)
    else:
        ctl = 0.0
        atl = 0.0
        history_start = today - timedelta(days=120)

    actual_by_day = await repository.activity_tss_by_day(
        db, user_id, min(history_start, today), today
    )

    cursor = history_start
    while cursor <= today:
        tss = actual_by_day.get(cursor, 0.0)
        ctl += (tss - ctl) / 42
        atl += (tss - atl) / 7
        cursor += timedelta(days=1)

    # TSS planificado por día (incluye entradas movidas en local)
    planned_by_day: dict[date, float] = {}
    try:
        scheduled = await get_scheduled_workouts(db, user_id, days)
    except Exception:
        scheduled = []
    for workout in scheduled:
        try:
            day = date.fromisoformat(str(workout.get("date", ""))[:10])
        except ValueError:
            continue
        value = workout.get("planned_tss")
        if value:
            planned_by_day[day] = planned_by_day.get(day, 0.0) + float(value)

    def _row(day: date) -> dict:
        return {
            "date": day.isoformat(),
            "planned_tss": round(planned_by_day.get(day, 0.0), 1),
            "actual_tss": round(actual_by_day.get(day, 0.0), 1),
            "ctl": round(ctl, 1),
            "atl": round(atl, 1),
            "tsb": round(ctl - atl, 1),
        }

    rows = [_row(today)]
    for offset in range(1, days + 1):
        day = today + timedelta(days=offset)
        tss = planned_by_day.get(day, 0.0)
        ctl += (tss - ctl) / 42
        atl += (tss - atl) / 7
        rows.append(_row(day))
    return rows


def _channel_non_null_count(values: Any) -> int:
    if not isinstance(values, list):
        return 0
    total = 0
    for value in values:
        if value is None:
            continue
        if isinstance(value, (int, float)) and value == 0:
            total += 1
            continue
        if value:
            total += 1
    return total


def _stream_payload_score(channels: dict[str, Any] | None) -> int:
    if not isinstance(channels, dict):
        return 0
    weights = {
        "time": 2,
        "watts": 6,
        "heartrate": 4,
        "cadence": 3,
        "distance": 4,
        "altitude": 2,
        "velocity_smooth": 2,
        "latitude": 2,
        "longitude": 2,
        "temperature": 1,
    }
    score = 0
    for key, values in channels.items():
        count = _channel_non_null_count(values)
        if count:
            score += count * weights.get(key, 1)
    return score


def _choose_channel_values(existing: Any, incoming: Any) -> Any:
    if not isinstance(existing, list):
        return incoming
    if not isinstance(incoming, list):
        return existing
    existing_score = (_channel_non_null_count(existing), len(existing))
    incoming_score = (_channel_non_null_count(incoming), len(incoming))
    if incoming_score > existing_score:
        return incoming
    return existing


def _merge_stream_channels(existing: dict[str, Any] | None, incoming: dict[str, Any] | None) -> dict[str, Any]:
    existing = existing or {}
    incoming = incoming or {}
    merged: dict[str, Any] = {}
    for key in sorted(set(existing) | set(incoming)):
        if key in existing and key in incoming:
            merged[key] = _choose_channel_values(existing[key], incoming[key])
        elif key in incoming:
            merged[key] = incoming[key]
        else:
            merged[key] = existing[key]
    return merged


def _safe_float(value: Any) -> float | None:
    if value in (None, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _safe_int(value: Any) -> int | None:
    number = _safe_float(value)
    if number is None:
        return None
    return int(round(number))


def _sha1_text(value: str) -> str:
    return hashlib.sha1(value.encode("utf-8", errors="ignore")).hexdigest()


def _garmin_extractor_path() -> Path:
    current = Path(__file__).resolve()
    explicit_candidates = [
        Path("/workspace/scripts/extract_garmin_fit_zip_streams.py"),
        Path.cwd() / "scripts" / "extract_garmin_fit_zip_streams.py",
    ]
    for candidate in explicit_candidates:
        if candidate.exists():
            return candidate
    for parent in current.parents:
        candidate = parent / "scripts" / "extract_garmin_fit_zip_streams.py"
        if candidate.exists():
            return candidate
    fallback = current.parents[-1] / "scripts" / "extract_garmin_fit_zip_streams.py"
    return fallback


def _load_garmin_extractor() -> ModuleType:
    global _GARMIN_EXTRACTOR_MODULE
    if _GARMIN_EXTRACTOR_MODULE is not None:
        return _GARMIN_EXTRACTOR_MODULE
    extractor_path = _garmin_extractor_path()
    if not extractor_path.exists():
        raise FileNotFoundError(f"Garmin extractor not found: {extractor_path}")
    spec = importlib.util.spec_from_file_location("extract_garmin_fit_zip_streams", extractor_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load Garmin extractor module: {extractor_path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    _GARMIN_EXTRACTOR_MODULE = module
    return module


def _csv_float(value: str | None) -> float | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    if "," in text and "." not in text:
        text = text.replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return None


def _csv_int(value: str | None) -> int | None:
    number = _csv_float(value)
    if number is None:
        return None
    return int(round(number))


def _distance_m_between(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    return radius * 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(1.0 - a, 0.0)))


def _parse_dt(raw: Any) -> datetime | None:
    if not raw:
        return None
    cleaned = str(raw).replace(" ", "T")
    try:
        dt = datetime.fromisoformat(cleaned)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _np_from_stream(power_values: list[float]) -> float | None:
    if len(power_values) < 30:
        return None
    rolling: list[float] = []
    window_sum = sum(power_values[:30])
    rolling.append(window_sum / 30.0)
    for idx in range(30, len(power_values)):
        window_sum += power_values[idx] - power_values[idx - 30]
        rolling.append(window_sum / 30.0)
    if not rolling:
        return None
    fourth_mean = sum(value ** 4 for value in rolling) / len(rolling)
    return round(fourth_mean ** 0.25, 2)


def _infer_activity_type(raw_value: str | None, sport: str | None) -> str:
    text = f"{raw_value or ''} {sport or ''}".lower()
    if "cycl" in text or "bike" in text or "virtual" in text or "ride" in text:
        return "cycling"
    if "run" in text or "trail" in text:
        return "running"
    if "walk" in text:
        return "walking"
    if "swim" in text:
        return "swimming"
    if "hike" in text or "hiking" in text:
        return "hiking"
    if "strength" in text or "fuerza" in text or "weight" in text:
        return "strength_training"
    if "surf" in text:
        return "surfing"
    if "padel" in text or "tennis" in text:
        return "padel"
    if "yoga" in text:
        return "yoga"
    if "cardio" in text:
        return "cardio"
    return raw_value or sport or "other"


def _map_stream_csv_to_channels(rows: list[dict[str, str]]) -> tuple[dict[str, list[Any]], dict[str, Any]]:
    channels: dict[str, list[Any]] = {
        "time": [],
        "distance": [],
        "altitude": [],
        "velocity_smooth": [],
        "heartrate": [],
        "cadence": [],
        "watts": [],
        "temperature": [],
        "latitude": [],
        "longitude": [],
    }
    start_ts = None
    end_ts = None
    observed_count = 0

    for row in rows:
        timestamp = _parse_dt(row.get("timestamp"))
        if timestamp is not None:
            if start_ts is None:
                start_ts = timestamp
            end_ts = timestamp
        elapsed_s = _safe_float(row.get("elapsed_s"))
        channels["time"].append(int(elapsed_s) if elapsed_s is not None else None)
        channels["distance"].append(_safe_float(row.get("distance_m")))
        channels["altitude"].append(_safe_float(row.get("altitude_m")))
        channels["velocity_smooth"].append(_safe_float(row.get("speed_m_s")))
        channels["heartrate"].append(_safe_int(row.get("heart_rate_bpm")))
        channels["cadence"].append(_safe_int(row.get("cadence_rpm")))
        channels["watts"].append(_safe_int(row.get("power_w")))
        channels["temperature"].append(_safe_float(row.get("temperature_c")))
        channels["latitude"].append(_safe_float(row.get("latitude")))
        channels["longitude"].append(_safe_float(row.get("longitude")))
        if row.get("observed") not in (None, "", "0"):
            observed_count += 1

    meta = {
        "start_timestamp": start_ts.isoformat() if start_ts else None,
        "end_timestamp": end_ts.isoformat() if end_ts else None,
        "observed_count": observed_count,
    }
    return channels, meta


def _build_activity_row_from_stream(
    manifest_row: dict[str, str],
    channels: dict[str, list[Any]],
    meta: dict[str, Any],
    ftp_watts: int | None,
) -> dict[str, Any] | None:
    start_dt = _parse_dt(manifest_row.get("activity_start") or meta.get("start_timestamp"))
    end_dt = _parse_dt(manifest_row.get("activity_end") or meta.get("end_timestamp"))
    if start_dt is None:
        return None

    observed_seconds = _safe_int(manifest_row.get("second_rows")) or len(channels.get("time", []))
    moving_time_seconds = max(observed_seconds - 1, 0) if observed_seconds else None
    distance_values = [value for value in channels.get("distance", []) if isinstance(value, (int, float))]
    distance_meters = round(distance_values[-1], 2) if distance_values else None

    power_values = [float(value) for value in channels.get("watts", []) if isinstance(value, (int, float))]
    hr_values = [float(value) for value in channels.get("heartrate", []) if isinstance(value, (int, float))]
    avg_power = round(sum(power_values) / len(power_values), 2) if power_values else None
    avg_hr = round(sum(hr_values) / len(hr_values), 2) if hr_values else None
    np_value = _np_from_stream(power_values)
    if np_value is None and avg_power is not None:
        np_value = avg_power

    intensity_factor = None
    if ftp_watts and ftp_watts > 0 and np_value is not None:
        intensity_factor = round(np_value / ftp_watts, 4)

    training_load = None
    if moving_time_seconds and ftp_watts and intensity_factor is not None:
        hours = moving_time_seconds / 3600.0
        training_load = round(hours * (intensity_factor ** 2) * 100.0, 4)

    efficiency_factor = None
    if np_value is not None and avg_hr and avg_hr > 0:
        efficiency_factor = round(np_value / avg_hr, 4)

    kilojoules = None
    if avg_power is not None and moving_time_seconds:
        kilojoules = round(avg_power * moving_time_seconds / 1000.0, 2)

    external_id = manifest_row.get("zip_entry") or manifest_row.get("output_csv_gz") or start_dt.isoformat()
    name = f"Garmin archivo {start_dt.date().isoformat()}"
    activity_type = _infer_activity_type(None, manifest_row.get("sport"))

    raw_data = {
        "zip_file": manifest_row.get("zip_file"),
        "zip_entry": manifest_row.get("zip_entry"),
        "sport": manifest_row.get("sport"),
        "activity_start": start_dt.isoformat(),
        "activity_end": end_dt.isoformat() if end_dt else None,
        "observed_rows": _safe_int(manifest_row.get("observed_rows")),
        "second_rows": _safe_int(manifest_row.get("second_rows")),
        "missing_seconds": _safe_int(manifest_row.get("missing_seconds")),
        "stream_file": manifest_row.get("output_csv_gz"),
        "observed_count": meta.get("observed_count"),
        "stream_channels": sorted(channels.keys()),
    }

    return {
        "external_id": str(external_id),
        "date": start_dt.date(),
        "name": name,
        "activity_type": activity_type,
        "moving_time_seconds": moving_time_seconds,
        "distance_meters": distance_meters,
        "avg_power_watts": avg_power,
        "normalized_power_watts": np_value,
        "avg_heart_rate": avg_hr,
        "training_load": training_load,
        "intensity_factor": intensity_factor,
        "efficiency_factor": efficiency_factor,
        "kilojoules": kilojoules,
        "raw_data": raw_data,
        "synced_at": datetime.now(UTC),
    }


def _build_manifest_row_from_import(
    *,
    source_name: str,
    file_name: str,
    sport: str,
    stream_path: Path,
    channels: dict[str, list[Any]],
    meta: dict[str, Any],
) -> dict[str, str]:
    start_dt = _parse_dt(meta.get("start_timestamp"))
    end_dt = _parse_dt(meta.get("end_timestamp"))
    if start_dt is None:
        raise ValueError(f"Unable to determine start timestamp for {file_name}")
    observed_rows = _safe_int(meta.get("observed_count")) or 0
    second_rows = max((len(values) for values in channels.values() if isinstance(values, list)), default=0)
    missing_seconds = max(second_rows - observed_rows, 0)
    return {
        "zip_file": source_name,
        "zip_entry": file_name,
        "activity_start": start_dt.isoformat(),
        "activity_end": end_dt.isoformat() if end_dt else start_dt.isoformat(),
        "sport": sport,
        "observed_rows": str(observed_rows),
        "second_rows": str(second_rows),
        "missing_seconds": str(missing_seconds),
        "output_csv_gz": str(stream_path),
    }


def _normalize_manual_channels(
    channels: dict[str, list[Any]],
    meta: dict[str, Any],
) -> tuple[dict[str, list[Any]], dict[str, Any]]:
    normalized: dict[str, list[Any]] = {
        "time": [],
        "distance": [],
        "altitude": [],
        "velocity_smooth": [],
        "heartrate": [],
        "cadence": [],
        "watts": [],
        "temperature": [],
        "latitude": [],
        "longitude": [],
    }
    sample_count = max((len(values) for values in channels.values() if isinstance(values, list)), default=0)
    observed_count = 0
    start_dt = _parse_dt(meta.get("start_timestamp"))
    for idx in range(sample_count):
        time_value = channels.get("time", [])
        elapsed = _safe_int(time_value[idx]) if idx < len(time_value) else None
        normalized["time"].append(elapsed if elapsed is not None else idx)
        row_has_value = False
        for source_key, target_key, caster in (
            ("distance", "distance", _safe_float),
            ("altitude", "altitude", _safe_float),
            ("velocity_smooth", "velocity_smooth", _safe_float),
            ("heartrate", "heartrate", _safe_int),
            ("cadence", "cadence", _safe_int),
            ("watts", "watts", _safe_int),
            ("temperature", "temperature", _safe_float),
            ("latitude", "latitude", _safe_float),
            ("longitude", "longitude", _safe_float),
        ):
            values = channels.get(source_key, [])
            raw_value = values[idx] if idx < len(values) else None
            value = caster(raw_value)
            normalized[target_key].append(value)
            row_has_value = row_has_value or value is not None
        if row_has_value:
            observed_count += 1

    end_dt = None
    if start_dt is not None and sample_count:
        end_dt = start_dt + timedelta(seconds=sample_count - 1)
    normalized_meta = {
        "start_timestamp": start_dt.isoformat() if start_dt else None,
        "end_timestamp": end_dt.isoformat() if end_dt else None,
        "observed_count": observed_count,
    }
    return normalized, normalized_meta


def _parse_gpx_stream(content: bytes) -> tuple[dict[str, list[Any]], dict[str, Any], str]:
    root = ET.fromstring(content)
    ns_uri = root.tag[root.tag.find("{") + 1:root.tag.find("}")] if root.tag.startswith("{") else ""
    ns = {"gpx": ns_uri} if ns_uri else {}

    def path(tag: str) -> str:
        return f"gpx:{tag}" if ns else tag

    points = root.findall(f".//{path('trkpt')}", ns)
    if not points:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "GPX file does not contain track points")

    channels: dict[str, list[Any]] = {
        "time": [],
        "distance": [],
        "altitude": [],
        "velocity_smooth": [],
        "heartrate": [],
        "cadence": [],
        "watts": [],
        "temperature": [],
        "latitude": [],
        "longitude": [],
    }

    start_dt: datetime | None = None
    prev_dt: datetime | None = None
    prev_lat: float | None = None
    prev_lon: float | None = None
    cumulative_distance = 0.0
    observed_count = 0

    for index, point in enumerate(points):
        lat = _safe_float(point.attrib.get("lat"))
        lon = _safe_float(point.attrib.get("lon"))
        ele = _safe_float(point.findtext(path("ele"), default=None, namespaces=ns))
        timestamp = _parse_dt(point.findtext(path("time"), default=None, namespaces=ns))
        if timestamp is None:
            if start_dt is None:
                timestamp = datetime.now(UTC)
            elif prev_dt is not None:
                timestamp = prev_dt + timedelta(seconds=1)
        if timestamp is None:
            continue
        if start_dt is None:
            start_dt = timestamp
        elapsed = int((timestamp - start_dt).total_seconds()) if start_dt else index
        if prev_dt is not None and timestamp <= prev_dt:
            timestamp = prev_dt + timedelta(seconds=1)
            elapsed = int((timestamp - start_dt).total_seconds()) if start_dt else index

        segment_distance = 0.0
        if prev_lat is not None and prev_lon is not None and lat is not None and lon is not None:
            segment_distance = _distance_m_between(prev_lat, prev_lon, lat, lon)
            cumulative_distance += segment_distance

        delta_seconds = (timestamp - prev_dt).total_seconds() if prev_dt is not None else 0
        speed = segment_distance / delta_seconds if delta_seconds and segment_distance else None

        hr = None
        cad = None
        for child in point.iter():
            tag = child.tag.split("}")[-1]
            if tag == "hr" and hr is None:
                hr = _safe_int(child.text)
            if tag == "cad" and cad is None:
                cad = _safe_int(child.text)

        channels["time"].append(elapsed)
        channels["distance"].append(round(cumulative_distance, 2))
        channels["altitude"].append(ele)
        channels["velocity_smooth"].append(round(speed, 3) if speed is not None else None)
        channels["heartrate"].append(hr)
        channels["cadence"].append(cad)
        channels["watts"].append(None)
        channels["temperature"].append(None)
        channels["latitude"].append(lat)
        channels["longitude"].append(lon)
        if any(value is not None for value in (lat, lon, ele, hr, cad, speed)):
            observed_count += 1

        prev_dt = timestamp
        prev_lat = lat
        prev_lon = lon

    if start_dt is None or prev_dt is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unable to derive timestamps from GPX file")

    meta = {
        "start_timestamp": start_dt.isoformat(),
        "end_timestamp": prev_dt.isoformat(),
        "observed_count": observed_count,
    }
    sport = "cycling"
    return channels, meta, sport


def _parse_csv_stream(content: bytes) -> tuple[dict[str, list[Any]], dict[str, Any], str]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("latin-1")
    reader = csv.DictReader(io.StringIO(text))
    rows = list(reader)
    if not rows:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "CSV file is empty")

    headers = {str(name).strip().lower(): name for name in (reader.fieldnames or []) if name}

    def pick(*candidates: str) -> str | None:
        for candidate in candidates:
            if candidate in headers:
                return headers[candidate]
        return None

    time_key = pick("elapsed_s", "time", "seconds", "elapsed", "sec")
    distance_key = pick("distance_m", "distance", "distance_meters", "dist")
    altitude_key = pick("altitude_m", "altitude", "elevation", "ele")
    speed_key = pick("speed_m_s", "speed", "velocity_smooth")
    hr_key = pick("heart_rate_bpm", "heartrate", "heart_rate", "hr")
    cadence_key = pick("cadence_rpm", "cadence", "cad")
    power_key = pick("power_w", "watts", "power")
    temp_key = pick("temperature_c", "temperature", "temp")
    lat_key = pick("latitude", "lat")
    lon_key = pick("longitude", "lon", "lng")
    timestamp_key = pick("timestamp", "time_iso", "datetime")

    channels: dict[str, list[Any]] = {
        "time": [],
        "distance": [],
        "altitude": [],
        "velocity_smooth": [],
        "heartrate": [],
        "cadence": [],
        "watts": [],
        "temperature": [],
        "latitude": [],
        "longitude": [],
    }

    start_dt: datetime | None = None
    observed_count = 0

    for index, row in enumerate(rows):
        elapsed = _csv_int(row.get(time_key)) if time_key else None
        timestamp = _parse_dt(row.get(timestamp_key)) if timestamp_key else None
        if timestamp is not None and start_dt is None:
            start_dt = timestamp - timedelta(seconds=elapsed or 0)
        if elapsed is None:
            if timestamp is not None and start_dt is not None:
                elapsed = int((timestamp - start_dt).total_seconds())
            else:
                elapsed = index
        channels["time"].append(elapsed)

        values = {
            "distance": _csv_float(row.get(distance_key)) if distance_key else None,
            "altitude": _csv_float(row.get(altitude_key)) if altitude_key else None,
            "velocity_smooth": _csv_float(row.get(speed_key)) if speed_key else None,
            "heartrate": _csv_int(row.get(hr_key)) if hr_key else None,
            "cadence": _csv_int(row.get(cadence_key)) if cadence_key else None,
            "watts": _csv_int(row.get(power_key)) if power_key else None,
            "temperature": _csv_float(row.get(temp_key)) if temp_key else None,
            "latitude": _csv_float(row.get(lat_key)) if lat_key else None,
            "longitude": _csv_float(row.get(lon_key)) if lon_key else None,
        }
        for key, value in values.items():
            channels[key].append(value)
        if any(value is not None for value in values.values()):
            observed_count += 1

    if start_dt is None:
        start_dt = datetime.now(UTC)
    end_dt = start_dt + timedelta(seconds=max(len(rows) - 1, 0))
    sport = "cycling"
    activity_type_hint = (pick("sport", "activity_type", "type") or "")
    if activity_type_hint:
        sport_values = [str(row.get(activity_type_hint) or "").strip().lower() for row in rows if row.get(activity_type_hint)]
        if sport_values:
            sport = sport_values[0]

    meta = {
        "start_timestamp": start_dt.isoformat(),
        "end_timestamp": end_dt.isoformat(),
        "observed_count": observed_count,
    }
    return channels, meta, sport


def _write_stream_csv(stream_path: Path, channels: dict[str, list[Any]], meta: dict[str, Any]) -> None:
    sample_count = max((len(values) for values in channels.values() if isinstance(values, list)), default=0)
    stream_path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(stream_path, "wt", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=[
            "timestamp",
            "elapsed_s",
            "observed",
            "distance_m",
            "altitude_m",
            "speed_m_s",
            "heart_rate_bpm",
            "cadence_rpm",
            "power_w",
            "temperature_c",
            "latitude",
            "longitude",
        ])
        writer.writeheader()
        start_dt = _parse_dt(meta.get("start_timestamp"))
        observed_rows: dict[int, dict[str, Any]] = {}
        max_elapsed = 0
        for index in range(sample_count):
            elapsed = _safe_int(channels.get("time", [index])[index] if index < len(channels.get("time", [])) else index)
            elapsed = elapsed if elapsed is not None and elapsed >= 0 else index
            max_elapsed = max(max_elapsed, elapsed)
            row = {
                "elapsed_s": elapsed,
                "observed": 1 if any(
                    _tcx_channel_value(channels, key, index) is not None
                    for key in ("distance", "altitude", "velocity_smooth", "heartrate", "cadence", "watts", "temperature", "latitude", "longitude")
                ) else 0,
                "distance_m": _tcx_channel_value(channels, "distance", index),
                "altitude_m": _tcx_channel_value(channels, "altitude", index),
                "speed_m_s": _tcx_channel_value(channels, "velocity_smooth", index),
                "heart_rate_bpm": _tcx_channel_value(channels, "heartrate", index),
                "cadence_rpm": _tcx_channel_value(channels, "cadence", index),
                "power_w": _tcx_channel_value(channels, "watts", index),
                "temperature_c": _tcx_channel_value(channels, "temperature", index),
                "latitude": _tcx_channel_value(channels, "latitude", index),
                "longitude": _tcx_channel_value(channels, "longitude", index),
            }
            observed_rows[elapsed] = row

        for elapsed in range(max_elapsed + 1):
            timestamp = (start_dt + timedelta(seconds=elapsed)).isoformat() if start_dt else None
            row = observed_rows.get(elapsed) or {
                "elapsed_s": elapsed,
                "observed": 0,
                "distance_m": None,
                "altitude_m": None,
                "speed_m_s": None,
                "heart_rate_bpm": None,
                "cadence_rpm": None,
                "power_w": None,
                "temperature_c": None,
                "latitude": None,
                "longitude": None,
            }
            writer.writerow({"timestamp": timestamp, **row})


def _iter_zip_upload_entries(content: bytes) -> list[tuple[str, bytes]]:
    """Return (entry_path, content) pairs for every supported activity file in the ZIP.

    entry_path preserves the full relative path inside the archive so that files
    with the same basename in different directories get distinct external_ids.
    Callers that need a display name should use Path(entry_path).name.
    """
    entries: list[tuple[str, bytes]] = []
    seen_paths: set[str] = set()
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        for member in archive.infolist():
            if member.is_dir():
                continue
            # Normalise path separators and strip leading slashes
            rel_path = member.filename.replace("\\", "/").lstrip("/")
            basename = Path(rel_path).name
            if not basename:
                continue
            lower_name = basename.lower()
            if lower_name.endswith((".fit", ".fit.gz", ".gpx", ".gpx.gz", ".csv", ".csv.gz")):
                # Use the full relative path as the unique key; deduplicate exact duplicates
                if rel_path not in seen_paths:
                    seen_paths.add(rel_path)
                    entries.append((rel_path, archive.read(member)))
    return entries


def _store_import_job_progress(job_id: int, data: dict[str, Any]) -> None:
    _IMPORT_JOB_PROGRESS[job_id] = data


def _clear_import_job_progress(job_id: int) -> None:
    _IMPORT_JOB_PROGRESS.pop(job_id, None)


def get_import_job_progress(job_id: int) -> dict[str, Any] | None:
    return _IMPORT_JOB_PROGRESS.get(job_id)


async def _ensure_import_job_not_cancelled(db: AsyncSession, job_id: int | None) -> None:
    if job_id is None:
        return
    job = await repository.get_sync_job(db, job_id)
    if job and job.status == "cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "Import cancelled by user")


async def import_activity_files(
    db: AsyncSession,
    user_id: int,
    files: list[UploadFile],
    *,
    max_years: int = 8,
    job_id: int | None = None,
) -> dict[str, Any]:
    if not files:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Select at least one file to import")

    profile = await db.scalar(select(AthleteProfile).where(AthleteProfile.user_id == user_id))
    ftp_watts = profile.ftp_watts if profile else None
    cutoff = date.today() - timedelta(days=max_years * 365)
    extractor = _load_garmin_extractor()

    stats = {
        "files_received": len(files),
        "total_items": 0,
        "processed_items": 0,
        "processed": 0,
        "imported": 0,
        "streams_written": 0,
        "skipped_old": 0,
        "skipped_invalid": 0,
        "errors": [],
    }

    import tempfile

    def update_progress(current_file: str | None = None) -> None:
        if job_id is None:
            return
        total_items = max(stats["total_items"], 1)
        progress = int(round((stats["processed_items"] / total_items) * 100))
        _store_import_job_progress(job_id, {
            "job_id": job_id,
            "progress_percent": max(0, min(progress, 100)),
            "processed_items": stats["processed_items"],
            "total_items": stats["total_items"],
            "imported": stats["imported"],
            "streams_written": stats["streams_written"],
            "skipped_old": stats["skipped_old"],
            "skipped_invalid": stats["skipped_invalid"],
            "current_file": current_file,
            "errors": list(stats["errors"]),
        })

    discovered_items = 0
    for file in files:
        await _ensure_import_job_not_cancelled(db, job_id)
        filename = Path(file.filename or "upload").name
        lower_name = filename.lower()
        if lower_name.endswith(".zip"):
            try:
                payload = await file.read()
                file.file.seek(0)
                discovered_items += len(_iter_zip_upload_entries(payload))
            except Exception:
                discovered_items += 1
        else:
            discovered_items += 1
    stats["total_items"] = discovered_items
    update_progress()

    with tempfile.TemporaryDirectory(prefix="activity_upload_import_") as temp_dir:
        root = Path(temp_dir)
        streams_root = root / "streams"
        streams_root.mkdir(parents=True, exist_ok=True)

        for index, file in enumerate(files):
            await _ensure_import_job_not_cancelled(db, job_id)
            filename = Path(file.filename or f"upload_{index}").name
            lower_name = filename.lower()
            try:
                payload = await file.read()
                if not payload:
                    raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{filename}: empty file")

                upload_entries = [(filename, payload)]
                if lower_name.endswith(".zip"):
                    upload_entries = _iter_zip_upload_entries(payload)
                    if not upload_entries:
                        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{filename}: ZIP without supported files")

                for entry_index, (entry_name, entry_payload) in enumerate(upload_entries):
                    await _ensure_import_job_not_cancelled(db, job_id)
                    # entry_name is the full relative path inside the ZIP (unique across dirs).
                    # Use only the basename for temp file names and display.
                    entry_basename = Path(entry_name).name
                    update_progress(entry_basename)
                    entry_lower = entry_name.lower()
                    if entry_lower.endswith(".fit.gz") or entry_lower.endswith(".fit"):
                        fit_path = root / f"{index}_{entry_index}_{entry_basename}"
                        fit_path.write_bytes(entry_payload)
                        if entry_lower.endswith(".fit"):
                            fit_path = fit_path.with_suffix(fit_path.suffix + ".gz")
                            fit_path.write_bytes(gzip.compress(entry_payload))
                        manifest_row = extractor.process_fit_gz_file(fit_path, streams_root)
                        if manifest_row is None:
                            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{entry_name}: no FIT records found")
                    elif entry_lower.endswith(".gpx") or entry_lower.endswith(".gpx.gz"):
                        if entry_lower.endswith(".gz"):
                            entry_payload = gzip.decompress(entry_payload)
                        channels, meta, sport = _parse_gpx_stream(entry_payload)
                        channels, meta = _normalize_manual_channels(channels, meta)
                        stream_path = streams_root / f"manual_{index}_{entry_index}_{_sha1_text(entry_name)}.csv.gz"
                        _write_stream_csv(stream_path, channels, meta)
                        manifest_row = _build_manifest_row_from_import(
                            source_name=filename,
                            file_name=entry_name,
                            sport=sport,
                            stream_path=stream_path,
                            channels=channels,
                            meta=meta,
                        )
                    elif entry_lower.endswith(".csv") or entry_lower.endswith(".csv.gz"):
                        if entry_lower.endswith(".gz"):
                            entry_payload = gzip.decompress(entry_payload)
                        channels, meta, sport = _parse_csv_stream(entry_payload)
                        channels, meta = _normalize_manual_channels(channels, meta)
                        stream_path = streams_root / f"manual_{index}_{entry_index}_{_sha1_text(entry_name)}.csv.gz"
                        _write_stream_csv(stream_path, channels, meta)
                        manifest_row = _build_manifest_row_from_import(
                            source_name=filename,
                            file_name=entry_name,
                            sport=sport,
                            stream_path=stream_path,
                            channels=channels,
                            meta=meta,
                        )
                    else:
                        raise HTTPException(
                            status.HTTP_422_UNPROCESSABLE_ENTITY,
                            f"{entry_name}: unsupported format. Accepted: .csv, .csv.gz, .fit, .fit.gz, .gpx, .gpx.gz, .zip",
                        )

                    start_dt = _parse_dt(manifest_row.get("activity_start"))
                    if start_dt is None:
                        stats["skipped_invalid"] += 1
                        continue
                    if start_dt.date() < cutoff:
                        stats["skipped_old"] += 1
                        continue

                    stream_path = Path(str(manifest_row["output_csv_gz"]))
                    with gzip.open(stream_path, "rt", encoding="utf-8", newline="") as gz_fh:
                        stream_rows = list(csv.DictReader(gz_fh))
                    channels, meta = _map_stream_csv_to_channels(stream_rows)
                    row = _build_activity_row_from_stream(manifest_row, channels, meta, ftp_watts)
                    if row is None:
                        stats["skipped_invalid"] += 1
                        continue

                    row["name"] = Path(entry_name).stem.split("/")[-1]
                    row["raw_data"] = {
                        **(row.get("raw_data") or {}),
                        "import_file_name": entry_name,
                        "import_container_name": filename if lower_name.endswith(".zip") else None,
                        "import_source": "manual_upload",
                    }

                    activity = await repository.upsert_activity(db, user_id, _GARMIN_FILE_SOURCE, row)
                    if activity is None:  # deleted by the user (tombstone)
                        stats["skipped_invalid"] += 1
                        continue
                    await db.flush()
                    source_activity = await repository.get_activity_by_source_external_id(
                        db,
                        user_id,
                        _GARMIN_FILE_SOURCE,
                        str(row["external_id"]),
                    )
                    target_activity = source_activity or activity
                    await repository.upsert_activity_stream(db, target_activity.id, str(row["external_id"]), channels)

                    stats["processed_items"] += 1
                    stats["processed"] += 1
                    stats["imported"] += 1
                    stats["streams_written"] += 1
                    update_progress(entry_name)
            except HTTPException as exc:
                stats["errors"].append(exc.detail)
                stats["processed_items"] += 1
                stats["skipped_invalid"] += 1
                update_progress(filename)
            except Exception as exc:
                stats["errors"].append(f"{filename}: {exc}")
                stats["processed_items"] += 1
                stats["skipped_invalid"] += 1
                update_progress(filename)

    await repository.run_dedup_for_user(db, user_id)
    await _ensure_import_job_not_cancelled(db, job_id)
    await db.commit()
    if job_id is not None:
        _store_import_job_progress(job_id, {
            "job_id": job_id,
            "progress_percent": 100,
            "processed_items": stats["processed_items"],
            "total_items": stats["total_items"],
            "imported": stats["imported"],
            "streams_written": stats["streams_written"],
            "skipped_old": stats["skipped_old"],
            "skipped_invalid": stats["skipped_invalid"],
            "current_file": None,
            "errors": list(stats["errors"]),
        })
    return stats


async def queue_activity_file_import(
    db: AsyncSession,
    user_id: int,
    triggered_by: int,
    files: list[UploadFile],
) -> dict[str, Any]:
    if not files:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Select at least one file to import")

    temp_root = Path(tempfile.mkdtemp(prefix="queued_activity_import_"))
    saved_files: list[Path] = []
    for index, upload in enumerate(files):
        filename = Path(upload.filename or f"upload_{index}").name
        target = temp_root / f"{index:04d}_{filename}"
        target.write_bytes(await upload.read())
        saved_files.append(target)

    job = await repository.create_sync_job(db, user_id, triggered_by, "garmin_file_import")
    _store_import_job_progress(job.id, {
        "job_id": job.id,
        "progress_percent": 0,
        "processed_items": 0,
        "total_items": 0,
        "imported": 0,
        "streams_written": 0,
        "skipped_old": 0,
        "skipped_invalid": 0,
        "current_file": None,
        "errors": [],
    })

    async def runner() -> None:
        from app.core.database import AsyncSessionLocal

        try:
            async with AsyncSessionLocal() as task_db:
                await repository.update_job_status(task_db, job.id, "running")
                reopened_files = []
                try:
                    for path in saved_files:
                        file_handle = path.open("rb")
                        reopened_files.append(UploadFile(filename=path.name.split("_", 1)[1], file=file_handle))
                    result = await import_activity_files(task_db, user_id, reopened_files, job_id=job.id)
                    try:
                        from app.modules.dynamics import service as dynamics_service

                        await dynamics_service.refresh_pending_evaluations(task_db, user_id)
                    except Exception:
                        pass
                    await repository.update_job_status(
                        task_db,
                        job.id,
                        "completed",
                        records_synced=int(result.get("imported") or 0),
                        error_message="; ".join(result.get("errors") or []) or None,
                    )
                finally:
                    for upload in reopened_files:
                        await upload.close()
        except HTTPException as exc:
            async with AsyncSessionLocal() as task_db:
                job_state = await repository.get_sync_job(task_db, job.id)
                if job_state and job_state.status == "cancelled":
                    progress = get_import_job_progress(job.id) or {}
                    _store_import_job_progress(job.id, {
                        "job_id": job.id,
                        "progress_percent": progress.get("progress_percent", 0),
                        "processed_items": progress.get("processed_items", 0),
                        "total_items": progress.get("total_items", 0),
                        "imported": progress.get("imported", 0),
                        "streams_written": progress.get("streams_written", 0),
                        "skipped_old": progress.get("skipped_old", 0),
                        "skipped_invalid": progress.get("skipped_invalid", 0),
                        "current_file": None,
                        "errors": [str(exc.detail)],
                    })
                else:
                    await repository.update_job_status(task_db, job.id, "failed", error_message=str(exc.detail), records_synced=0)
        except Exception as exc:
            async with AsyncSessionLocal() as task_db:
                await repository.update_job_status(task_db, job.id, "failed", error_message=str(exc), records_synced=0)
        finally:
            shutil.rmtree(temp_root, ignore_errors=True)

    asyncio.create_task(runner())
    return {
        "job_id": job.id,
        "status": job.status,
    }


async def import_garmin_file_history(
    db: AsyncSession,
    user_id: int,
    manifest_path: str | Path,
    *,
    max_years: int = 4,
    dry_run: bool = False,
    limit: int | None = None,
) -> dict[str, Any]:
    manifest = Path(manifest_path)
    if not manifest.exists():
        raise FileNotFoundError(f"Manifest not found: {manifest}")

    profile = await db.scalar(select(AthleteProfile).where(AthleteProfile.user_id == user_id))
    ftp_watts = profile.ftp_watts if profile else None
    cutoff = date.today() - timedelta(days=max_years * 365)

    stats = {
        "processed": 0,
        "imported": 0,
        "streams_written": 0,
        "skipped_old": 0,
        "skipped_invalid": 0,
        "dry_run": dry_run,
    }

    with manifest.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        for manifest_row in reader:
            if limit is not None and stats["processed"] >= limit:
                break
            start_dt = _parse_dt(manifest_row.get("activity_start"))
            if start_dt is None:
                stats["skipped_invalid"] += 1
                continue
            if start_dt.date() < cutoff:
                stats["skipped_old"] += 1
                continue

            stream_file = manifest_row.get("output_csv_gz")
            if not stream_file:
                stats["skipped_invalid"] += 1
                continue
            stream_path = Path(stream_file)
            if not stream_path.exists():
                stats["skipped_invalid"] += 1
                continue

            with gzip.open(stream_path, "rt", encoding="utf-8", newline="") as gz_fh:
                stream_rows = list(csv.DictReader(gz_fh))

            channels, meta = _map_stream_csv_to_channels(stream_rows)
            row = _build_activity_row_from_stream(manifest_row, channels, meta, ftp_watts)
            if row is None:
                stats["skipped_invalid"] += 1
                continue

            stats["processed"] += 1
            if dry_run:
                stats["imported"] += 1
                stats["streams_written"] += 1
                continue

            activity = await repository.upsert_activity(db, user_id, _GARMIN_FILE_SOURCE, row)
            if activity is None:  # deleted by the user (tombstone)
                stats["skipped_invalid"] += 1
                continue
            await db.flush()
            source_activity = await repository.get_activity_by_source_external_id(
                db,
                user_id,
                _GARMIN_FILE_SOURCE,
                str(row["external_id"]),
            )
            target_activity = source_activity or activity
            await repository.upsert_activity_stream(
                db,
                target_activity.id,
                str(row["external_id"]),
                channels,
            )
            stats["imported"] += 1
            stats["streams_written"] += 1

    if not dry_run:
        await repository.run_dedup_for_user(db, user_id)
        await db.commit()
    else:
        await db.rollback()

    return stats


def _activity_export_start_datetime(activity: ActivityRecord, stream: ActivityStream | None) -> datetime:
    raw = activity.raw_data or {}
    for key in ("startTimeGMT", "activity_start", "start_date", "startDate"):
        dt = _parse_dt(raw.get(key))
        if dt is not None:
            return dt
    channels = stream.channels if stream and isinstance(stream.channels, dict) else {}
    time_values = channels.get("time") if isinstance(channels, dict) else None
    if isinstance(time_values, list) and time_values:
        first_value = _safe_float(time_values[0])
        if first_value and first_value > 1_000_000_000:
            return datetime.fromtimestamp(first_value, tz=UTC)
    return datetime.combine(activity.date, time.min, tzinfo=UTC)


def _activity_export_sport(activity: ActivityRecord) -> str:
    text = f"{activity.activity_type or ''} {(activity.raw_data or {}).get('sport') or ''}".lower()
    if "cycl" in text or "bike" in text or "virtual" in text:
        return "Biking"
    if "run" in text:
        return "Running"
    return "Other"


def _tcx_trackpoint_time(start_dt: datetime, channels: dict[str, Any], index: int) -> datetime:
    time_values = channels.get("time")
    if isinstance(time_values, list) and index < len(time_values):
        raw_value = time_values[index]
        number = _safe_float(raw_value)
        if number is not None:
            if number > 1_000_000_000:
                return datetime.fromtimestamp(number, tz=UTC)
            return start_dt + timedelta(seconds=number)
    return start_dt + timedelta(seconds=index)


def _tcx_channel_value(channels: dict[str, Any], key: str, index: int) -> Any:
    values = channels.get(key)
    if not isinstance(values, list) or index >= len(values):
        return None
    return values[index]


def _tcx_bytes(activity: ActivityRecord, stream: ActivityStream | None) -> bytes:
    raw = activity.raw_data or {}
    channels = stream.channels if stream and isinstance(stream.channels, dict) else {}
    start_dt = _activity_export_start_datetime(activity, stream)
    root = ET.Element(f"{{{_TCX_NS}}}TrainingCenterDatabase")
    activities_el = ET.SubElement(root, f"{{{_TCX_NS}}}Activities")
    activity_el = ET.SubElement(activities_el, f"{{{_TCX_NS}}}Activity", Sport=_activity_export_sport(activity))
    _tcx_text(activity_el, f"{{{_TCX_NS}}}Id", start_dt.isoformat().replace("+00:00", "Z"))

    lap_el = ET.SubElement(activity_el, f"{{{_TCX_NS}}}Lap", StartTime=start_dt.isoformat().replace("+00:00", "Z"))
    _tcx_text(lap_el, f"{{{_TCX_NS}}}TotalTimeSeconds", round(float(activity.moving_time_seconds or 0), 2))
    _tcx_text(lap_el, f"{{{_TCX_NS}}}DistanceMeters", round(float(activity.distance_meters or 0), 2))
    _tcx_text(lap_el, f"{{{_TCX_NS}}}Calories", raw.get("calories") or 0)
    _tcx_text(lap_el, f"{{{_TCX_NS}}}Intensity", "Active")
    _tcx_text(lap_el, f"{{{_TCX_NS}}}TriggerMethod", "Manual")

    avg_hr = _safe_int(activity.avg_heart_rate)
    if avg_hr is not None:
        avg_hr_el = ET.SubElement(lap_el, f"{{{_TCX_NS}}}AverageHeartRateBpm")
        _tcx_text(avg_hr_el, f"{{{_TCX_NS}}}Value", avg_hr)

    track_el = ET.SubElement(lap_el, f"{{{_TCX_NS}}}Track")
    sample_count = stream.sample_count if stream else 0
    if sample_count <= 0:
        sample_count = max((len(v) for v in channels.values() if isinstance(v, list)), default=0)
    for index in range(sample_count):
        point_el = ET.SubElement(track_el, f"{{{_TCX_NS}}}Trackpoint")
        _tcx_text(point_el, f"{{{_TCX_NS}}}Time", _tcx_trackpoint_time(start_dt, channels, index).isoformat().replace("+00:00", "Z"))
        lat = _safe_float(_tcx_channel_value(channels, "latitude", index))
        lon = _safe_float(_tcx_channel_value(channels, "longitude", index))
        if lat is not None and lon is not None:
            pos_el = ET.SubElement(point_el, f"{{{_TCX_NS}}}Position")
            _tcx_text(pos_el, f"{{{_TCX_NS}}}LatitudeDegrees", lat)
            _tcx_text(pos_el, f"{{{_TCX_NS}}}LongitudeDegrees", lon)
        altitude = _safe_float(_tcx_channel_value(channels, "altitude", index))
        if altitude is not None:
            _tcx_text(point_el, f"{{{_TCX_NS}}}AltitudeMeters", round(altitude, 2))
        distance = _safe_float(_tcx_channel_value(channels, "distance", index))
        if distance is not None:
            _tcx_text(point_el, f"{{{_TCX_NS}}}DistanceMeters", round(distance, 2))
        hr = _safe_int(_tcx_channel_value(channels, "heartrate", index))
        if hr is not None:
            hr_el = ET.SubElement(point_el, f"{{{_TCX_NS}}}HeartRateBpm")
            _tcx_text(hr_el, f"{{{_TCX_NS}}}Value", hr)
        cadence = _safe_int(_tcx_channel_value(channels, "cadence", index))
        if cadence is not None:
            _tcx_text(point_el, f"{{{_TCX_NS}}}Cadence", cadence)
        speed = _safe_float(_tcx_channel_value(channels, "velocity_smooth", index))
        watts = _safe_int(_tcx_channel_value(channels, "watts", index))
        if speed is not None or watts is not None:
            ext_el = ET.SubElement(point_el, f"{{{_TCX_NS}}}Extensions")
            tpx_el = ET.SubElement(ext_el, f"{{{_ACTIVITY_EXT_NS}}}TPX")
            if speed is not None:
                _tcx_text(tpx_el, f"{{{_ACTIVITY_EXT_NS}}}Speed", round(speed, 3))
            if watts is not None:
                _tcx_text(tpx_el, f"{{{_ACTIVITY_EXT_NS}}}Watts", watts)

    creator_el = ET.SubElement(activity_el, f"{{{_TCX_NS}}}Creator", {f"{{{_XSI_NS}}}type": "Device_t"})
    _tcx_text(creator_el, f"{{{_TCX_NS}}}Name", activity.name or "Activity")
    _tcx_text(creator_el, f"{{{_TCX_NS}}}UnitId", raw.get("deviceId") or 0)
    _tcx_text(creator_el, f"{{{_TCX_NS}}}ProductID", raw.get("productId") or 0)

    author_el = ET.SubElement(root, f"{{{_TCX_NS}}}Author", {f"{{{_XSI_NS}}}type": "Application_t"})
    _tcx_text(author_el, f"{{{_TCX_NS}}}Name", "web_ia")
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _tcx_text(parent: ET.Element, tag: str, value: Any) -> ET.Element:
    node = ET.SubElement(parent, tag)
    node.text = "" if value is None else str(value)
    return node


def _export_file_slug(activity: ActivityRecord) -> str:
    base = f"{activity.date.isoformat()}_{activity.id}_{activity.source}"
    return "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in base)


def default_garmin_file_manifest_path() -> Path:
    """Return the default path for the Garmin file manifest CSV.

    Resolution order:
    1. ``GARMIN_MANIFEST_PATH`` environment variable (if set and non-empty).
    2. ``/workspace/scripts/garmin_zip_streams_manifest.csv`` — the bind-mount
       path used by the production / dev containers.
    3. Walk up from ``__file__`` looking for ``scripts/garmin_zip_streams_manifest.csv``
       (useful for running outside a container).
    """
    import os as _os
    env_path = _os.environ.get("GARMIN_MANIFEST_PATH", "").strip()
    if env_path:
        return Path(env_path)

    # Preferred container path (bind-mounted from web_ia/scripts/)
    container_path = Path("/workspace/scripts/garmin_zip_streams_manifest.csv")
    if container_path.exists():
        return container_path

    # Walk-up fallback for local development
    current = Path(__file__).resolve().parent
    for _ in range(10):
        candidate = current / "scripts" / "garmin_zip_streams_manifest.csv"
        if candidate.exists():
            return candidate
        if current.parent == current:
            break
        current = current.parent

    # Return the container path even if it doesn't exist yet (will raise a clear FileNotFoundError later)
    return container_path


async def export_activities_zip(
    db: AsyncSession,
    user_id: int,
    start_date: date,
    end_date: date,
) -> tuple[bytes, str]:
    rows = await repository.list_activities_for_export(db, user_id, start_date, end_date)
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No activities found in the selected range")

    buffer = io.BytesIO()
    manifest_buffer = io.StringIO()
    writer = csv.writer(manifest_buffer)
    writer.writerow([
        "activity_id",
        "date",
        "name",
        "source",
        "sources",
        "external_id",
        "sample_count",
        "tcx_file",
    ])

    with zipfile.ZipFile(buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as archive:
        for activity, stream in rows:
            tcx_name = f"tcx/{_export_file_slug(activity)}.tcx"
            archive.writestr(tcx_name, _tcx_bytes(activity, stream))
            writer.writerow([
                activity.id,
                activity.date.isoformat(),
                activity.name or "",
                activity.source,
                ",".join(activity.sources or []),
                activity.external_id,
                stream.sample_count if stream else 0,
                tcx_name,
            ])
        archive.writestr("export_manifest.csv", manifest_buffer.getvalue().encode("utf-8"))

    filename = f"activities_{start_date.isoformat()}_{end_date.isoformat()}.zip"
    return buffer.getvalue(), filename


def _prefer_activity_row(current: ActivityRecord, candidate: ActivityRecord) -> ActivityRecord:
    current_score = _SOURCE_PRIORITY.get(current.source, 0)
    candidate_score = _SOURCE_PRIORITY.get(candidate.source, 0)
    if candidate_score > current_score:
        return candidate
    if current_score > candidate_score:
        return current

    current_channel_count = len((current.raw_data or {}).get("stream_channels") or []) if isinstance(current.raw_data, dict) else 0
    candidate_channel_count = len((candidate.raw_data or {}).get("stream_channels") or []) if isinstance(candidate.raw_data, dict) else 0
    if candidate_channel_count > current_channel_count:
        return candidate
    return current


# ── Private helpers ────────────────────────────────────────────────────────────

def _intervals_start(config) -> date:
    if config.last_intervals_sync_at:
        return config.last_intervals_sync_at.date() - timedelta(days=_BUFFER_DAYS)
    if config.intervals_sync_from:
        return config.intervals_sync_from
    return date.today() - timedelta(days=_DEFAULT_LOOKBACK_DAYS)


def _garmin_start(config) -> date:
    if config.last_garmin_sync_at:
        return config.last_garmin_sync_at.date() - timedelta(days=_BUFFER_DAYS)
    if config.garmin_sync_from:
        return config.garmin_sync_from
    return date.today() - timedelta(days=90)


def _map_intervals_activity(raw: dict, ftp: float) -> dict | None:
    ext_id = str(raw.get("id") or "")
    if not ext_id:
        return None

    date_str = (raw.get("start_date_local") or raw.get("startDateLocal") or "")[:10]
    if not date_str:
        return None

    np_val = float(raw.get("icu_weighted_avg_watts") or raw.get("weighted_average_watts") or 0)
    avg_hr = float(raw.get("average_heartrate") or raw.get("averageHeartRate") or 0)
    kj_raw = raw.get("icu_joules")
    kj = float(kj_raw) / 1000 if kj_raw else None

    # icu_intensity is a percentage (e.g. 82.85), so divide by 100 to get IF (0–1 ratio)
    raw_if = raw.get("icu_intensity_factor") or raw.get("intensity_factor")
    if raw_if is not None:
        if_val = round(float(raw_if), 4)
    elif raw.get("icu_intensity") is not None:
        if_val = round(float(raw["icu_intensity"]) / 100, 4)
    else:
        if_val = round(np_val / ftp, 4) if ftp > 0 and np_val > 0 else None

    raw_ef = raw.get("efficiency_factor") or raw.get("icu_efficiency_factor")
    if raw_ef is not None:
        ef_val = round(float(raw_ef), 4)
    else:
        ef_val = round(np_val / avg_hr, 4) if avg_hr > 0 and np_val > 0 else None

    return {
        "external_id": ext_id,
        "date": date.fromisoformat(date_str),
        "name": raw.get("name") or raw.get("type", "Actividad"),
        "activity_type": raw.get("type"),
        "moving_time_seconds": int(raw.get("moving_time") or 0) or None,
        "distance_meters": float(raw.get("distance") or 0) or None,
        "avg_power_watts": float(
            raw.get("icu_average_watts") or raw.get("average_watts") or 0
        ) or None,
        "normalized_power_watts": np_val or None,
        "avg_heart_rate": avg_hr or None,
        "training_load": float(raw.get("icu_training_load") or 0) or None,
        "intensity_factor": if_val,
        "efficiency_factor": ef_val,
        "kilojoules": kj,
        "raw_data": raw,
        "synced_at": datetime.now(UTC),
    }


def _map_wellness(raw: dict) -> dict | None:
    date_str = (raw.get("id") or raw.get("date") or "")[:10]
    if not date_str:
        return None

    ctl = raw.get("ctl")
    atl = raw.get("atl")
    tsb = raw.get("tsb")
    if tsb is None and ctl is not None and atl is not None:
        tsb = float(ctl) - float(atl)

    weight_raw = raw.get("weight")
    weight_kg = float(weight_raw) if weight_raw is not None and float(weight_raw) > 0 else None

    return {
        "date": date.fromisoformat(date_str),
        "ctl": float(ctl) if ctl is not None else None,
        "atl": float(atl) if atl is not None else None,
        "tsb": float(tsb) if tsb is not None else None,
        "hrv": float(raw["hrv"]) if raw.get("hrv") is not None else None,
        "resting_hr": int(raw["restingHR"]) if raw.get("restingHR") is not None else None,
        "synced_at": datetime.now(UTC),
        "weight_kg": weight_kg,
    }
