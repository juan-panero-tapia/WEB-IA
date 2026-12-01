from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import StreamingResponse

from app.core.deps import (
    AdminUser,
    CurrentUser,
    DB,
    ensure_athlete_read,
    ensure_workout_write,
    require_roles,
)
from app.modules.integrations import repository, service
from app.modules.integrations.schemas import (
    GarminCredentialIn,
    GarminMfaIn,
    InstagramCredentialIn,
    InstagramSessionIn,
    IntervalsCredentialIn,
    MoveScheduledWorkoutIn,
    PlannedTssIn,
    ScheduleWorkoutIn,
    SyncConfigUpdate,
    TriggerSyncIn,
    WorkoutIn,
)
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
# Note: fixed-path routes (/credentials, /sync, /sync-jobs, /wellness, /activities,
# /sync-all) are declared before /{user_id} routes to avoid conflicts.
router = APIRouter(prefix="/integrations", tags=["integrations"])


async def _scoped_user(payload: dict, athlete_id: int | None, db) -> int:
    """Usuario efectivo de la petición.

    Sin `athlete_id` opera sobre uno mismo. Con `athlete_id` exige el mismo
    acceso que el resto de vistas de atleta (admin siempre, coach solo sus
    atletas asignados) mediante `ensure_athlete_read`.
    """
    user_id = int(payload["sub"])
    if athlete_id is None or athlete_id == user_id:
        return user_id
    await ensure_athlete_read(payload, athlete_id, db)
    return athlete_id


async def _scoped_user_write(payload: dict, athlete_id: int | None, db) -> int:
    """Como _scoped_user pero para escritura de entrenamientos."""
    from fastapi import HTTPException, status

    user_id = int(payload["sub"])
    if athlete_id is None or athlete_id == user_id:
        if payload.get("role") == "athlete":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Tu rol no permite crear o modificar entrenamientos",
            )
        return user_id
    await ensure_workout_write(payload, athlete_id, db)
    return athlete_id


# ── Own credentials (any authenticated user) ───────────────────────────────────

@router.get("/credentials")
async def my_credentials(payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    creds = await service.get_credentials(db, user_id)
    return ok(creds)


@router.put("/credentials/garmin")
async def save_my_garmin(body: GarminCredentialIn, payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    await service.save_garmin_credentials(db, user_id, body.email, body.password)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "garmin"))


@router.post("/credentials/garmin/verify")
async def verify_my_garmin(payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    result = await service.verify_garmin(db, user_id)
    if isinstance(result, dict) and result.get("mfa_required"):
        return result  # {"mfa_required": True, "session_id": "..."}
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "garmin"))


@router.post("/credentials/garmin/mfa")
async def complete_my_garmin_mfa(body: GarminMfaIn, payload: CurrentUser, db: DB):
    """Submit the OTP code to finish a pending Garmin MFA login."""
    user_id = int(payload["sub"])
    await service.complete_garmin_mfa(db, user_id, body.session_id, body.code)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "garmin"))


@router.put("/credentials/intervals_icu")
async def save_my_intervals(body: IntervalsCredentialIn, payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    await service.save_intervals_credentials(db, user_id, body.athlete_id, body.api_key)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "intervals_icu"))


@router.post("/credentials/intervals_icu/verify")
async def verify_my_intervals(payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    await service.verify_intervals(db, user_id)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "intervals_icu"))


@router.put("/credentials/instagram")
async def save_my_instagram(body: InstagramCredentialIn, payload: AdminUser, db: DB):
    """Instagram: solo admin puede configurar la cuenta."""
    user_id = int(payload["sub"])
    await service.save_instagram_credentials(
        db, user_id, body.email, password=body.password, session_data=body.session_data
    )
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "instagram"))


@router.post("/credentials/instagram/session")
async def save_my_instagram_session(body: InstagramSessionIn, payload: AdminUser, db: DB):
    """Upload a pre-authenticated Instagram session (cookies, device settings, etc.)
    obtained from a real browser login. This bypasses username/password login
    which Instagram often blocks from server/VPS environments."""
    user_id = int(payload["sub"])
    await service.save_instagram_credentials(
        db, user_id, body.email, session_data=body.session_data
    )
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "instagram"))


@router.post("/credentials/instagram/verify")
async def verify_my_instagram(payload: AdminUser, db: DB):
    user_id = int(payload["sub"])
    await service.verify_instagram(db, user_id)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "instagram"))


@router.delete("/credentials/{service_name}", status_code=204)
async def disconnect_my_credential(service_name: str, payload: CurrentUser, db: DB):
    from fastapi import HTTPException, status as http_status
    if service_name not in ("garmin", "intervals_icu", "instagram"):
        raise HTTPException(http_status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown service")
    if service_name == "instagram" and payload.get("role") != "admin":
        raise HTTPException(http_status.HTTP_403_FORBIDDEN, "Instagram: solo admin")
    await repository.delete_credential(db, int(payload["sub"]), service_name)


# ── Own sync config (read-only for athlete; admin uses /{user_id}/sync-config) ─

@router.get("/sync-config")
async def my_sync_config(payload: CurrentUser, db: DB):
    config = await service.get_sync_config(db, int(payload["sub"]))
    return ok({
        "user_id": config.user_id,
        "max_syncs_per_hour": config.max_syncs_per_hour,
        "cooldown_seconds": config.cooldown_seconds,
        "intervals_sync_from": config.intervals_sync_from,
        "garmin_sync_from": config.garmin_sync_from,
        "last_intervals_sync_at": config.last_intervals_sync_at,
        "last_garmin_sync_at": config.last_garmin_sync_at,
    })


# ── Own sync trigger ───────────────────────────────────────────────────────────

@router.post("/sync")
async def trigger_my_sync(body: TriggerSyncIn, payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    is_admin = payload.get("role") == "admin"
    job = await service.trigger_sync(
        db, user_id, user_id, body.services,
        bypass_rate_limit=is_admin,
        lookback_days=body.lookback_days,
    )
    return ok({
        "id": job.id,
        "user_id": job.user_id,
        "triggered_by": job.triggered_by,
        "service": job.service,
        "status": job.status,
        "started_at": job.started_at,
        "completed_at": job.completed_at,
        "records_synced": job.records_synced,
        "error_message": job.error_message,
        "created_at": job.created_at,
    })


# ── Own sync jobs ──────────────────────────────────────────────────────────────

@router.get("/sync-jobs")
async def my_sync_jobs(payload: CurrentUser, db: DB):
    user_id = int(payload["sub"])
    await repository.expire_stale_jobs(db, user_id)
    jobs = await repository.list_sync_jobs(db, user_id)
    return ok([_job_dict(j) for j in jobs])


@router.post("/sync-jobs/{job_id}/cancel")
async def cancel_my_sync_job(job_id: int, payload: CurrentUser, db: DB):
    from fastapi import HTTPException, status
    user_id = int(payload["sub"])
    job = await repository.cancel_sync_job(db, job_id, user_id)
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sync job not found")
    return ok(_job_dict(job))


@router.get("/sync-jobs/{job_id}")
async def my_sync_job(job_id: int, payload: CurrentUser, db: DB):
    job = await repository.get_sync_job(db, job_id)
    if not job or job.user_id != int(payload["sub"]):
        from fastapi import HTTPException, status
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sync job not found")
    return ok(_job_dict(job))


@router.get("/scheduled-workouts")
async def my_scheduled_workouts(
    payload: CurrentUser,
    db: DB,
    days_ahead: Annotated[int, Query(ge=1, le=365)] = 60,
    athlete_id: Annotated[int | None, Query()] = None,
):
    """Entrenamientos programados en el calendario de Garmin (con TSS planificado)."""
    user_id = await _scoped_user(payload, athlete_id, db)
    workouts = await service.get_scheduled_workouts(db, user_id, days_ahead)
    return ok(workouts)


# ── Garmin workout builder ─────────────────────────────────────────────────────

@router.get("/garmin-workouts")
async def my_garmin_workouts(
    payload: CurrentUser,
    db: DB,
    start: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    """List cycling workouts stored in the user's Garmin Connect account."""
    user_id = int(payload["sub"])
    workouts = await service.list_garmin_workouts_for_user(db, user_id, start, limit)
    return ok(workouts)


@router.post("/garmin-workouts", status_code=201)
async def create_my_garmin_workout(
    body: WorkoutIn,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached", "coach"))],
    db: DB,
):
    """
    Build and upload a structured cycling workout to Garmin Connect.

    The workout will be visible in Garmin Connect and can be scheduled
    to a date so it syncs to the user's device.
    """
    user_id = int(payload["sub"])
    workout_dict = body.model_dump()
    created = await service.create_garmin_workout(db, user_id, workout_dict)
    return ok(created)


@router.put("/garmin-workouts/{workout_id}")
async def update_my_garmin_workout(
    workout_id: str,
    body: WorkoutIn,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached", "coach"))],
    db: DB,
):
    """Update an existing structured Garmin workout created by this app."""
    user_id = int(payload["sub"])
    updated = await service.update_garmin_workout_for_user(db, user_id, workout_id, body.model_dump())
    return ok(updated)


@router.delete("/garmin-workouts/{workout_id}", status_code=204)
async def delete_my_garmin_workout(
    workout_id: str,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached", "coach"))],
    db: DB,
):
    """Delete a workout from Garmin Connect."""
    user_id = int(payload["sub"])
    await service.delete_garmin_workout_for_user(db, user_id, workout_id)


@router.post("/garmin-workouts/schedule")
async def schedule_my_garmin_workout(
    body: ScheduleWorkoutIn,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached", "coach"))],
    db: DB,
):
    """
    Schedule a Garmin workout to the user's Garmin Connect calendar.

    Once scheduled, the workout appears on the device after the next sync
    with the Garmin Connect mobile app.
    """
    user_id = int(payload["sub"])
    result = await service.schedule_garmin_workout_for_user(
        db, user_id, body.workout_id, body.date.isoformat()
    )
    return ok(result)


@router.get("/garmin-workouts/{workout_id}")
async def my_garmin_workout_detail(
    workout_id: str,
    payload: CurrentUser,
    db: DB,
    athlete_id: Annotated[int | None, Query()] = None,
):
    """Detalle serie a serie de un entrenamiento (calentamiento, intervalos…)."""
    user_id = await _scoped_user(payload, athlete_id, db)
    return ok(await service.get_garmin_workout_detail(db, user_id, workout_id))


@router.patch("/garmin-workouts/{workout_id}")
async def patch_my_garmin_workout(
    workout_id: str,
    body: PlannedTssIn,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached", "coach"))],
    db: DB,
    athlete_id: Annotated[int | None, Query()] = None,
):
    """Fija el TSS objetivo (planificado) de un entrenamiento programado."""
    user_id = await _scoped_user_write(payload, athlete_id, db)
    return ok(
        await service.set_garmin_workout_planned_tss(
            db, user_id, workout_id, body.planned_tss, name=body.name
        )
    )


@router.delete("/scheduled-workouts")
async def delete_my_scheduled_workout(
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached", "coach"))],
    db: DB,
    workout_id: Annotated[str, Query(min_length=1)],
    date: Annotated[str, Query()],
    athlete_id: Annotated[int | None, Query()] = None,
):
    """Quita un entrenamiento del calendario (oculto local + intento en Garmin)."""
    from datetime import date as _date
    from fastapi import HTTPException, status

    user_id = await _scoped_user_write(payload, athlete_id, db)
    try:
        scheduled_date = _date.fromisoformat(date[:10])
    except ValueError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid date")
    return ok(
        await service.unschedule_workout_for_user(
            db, user_id, workout_id, scheduled_date
        )
    )


@router.post("/scheduled-workouts/move")
async def move_my_scheduled_workout(
    body: MoveScheduledWorkoutIn,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached", "coach"))],
    db: DB,
    athlete_id: Annotated[int | None, Query()] = None,
):
    """Mueve un entrenamiento programado a otra fecha (programar + ocultar origen)."""
    user_id = await _scoped_user_write(payload, athlete_id, db)
    return ok(
        await service.move_scheduled_workout_for_user(
            db, user_id, body.workout_id, body.from_date, body.to_date
        )
    )


@router.get("/forecast")
async def my_form_forecast(
    payload: CurrentUser,
    db: DB,
    days: Annotated[int, Query(ge=1, le=60)] = 21,
    athlete_id: Annotated[int | None, Query()] = None,
):
    """Previsión de CTL/ATL/TSB usando el TSS real + el TSS planificado."""
    user_id = await _scoped_user(payload, athlete_id, db)
    return ok(await service.get_forecast(db, user_id, days))


@router.delete("/activities/{activity_id}", status_code=204)
async def delete_my_activity(activity_id: int, payload: CurrentUser, db: DB):
    """Permanently delete a completed activity from the local database."""
    from fastapi import HTTPException, status
    user_id = int(payload["sub"])
    deleted = await repository.delete_activity(db, user_id, activity_id)
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")


# ── Own activity / wellness / sleep data ───────────────────────────────────────

@router.get("/activities")
async def my_activities(
    payload: CurrentUser,
    db: DB,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=500)] = 20,
    source: Annotated[str | None, Query()] = None,
    start_date: Annotated[str | None, Query()] = None,
    end_date: Annotated[str | None, Query()] = None,
):
    from datetime import date as _date
    user_id = int(payload["sub"])
    sd = _date.fromisoformat(start_date) if start_date else None
    ed = _date.fromisoformat(end_date) if end_date else None
    rows, total = await repository.list_activities(db, user_id, page, per_page, source, sd, ed)
    return {
        "data": [_activity_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.get("/activities/export")
async def my_activities_export(
    payload: CurrentUser,
    db: DB,
    start_date: Annotated[str, Query()],
    end_date: Annotated[str, Query()],
):
    from datetime import date as _date

    start = _date.fromisoformat(start_date)
    end = _date.fromisoformat(end_date)
    archive, filename = await service.export_activities_zip(db, int(payload["sub"]), start, end)
    return StreamingResponse(
        iter([archive]),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/activities/yearly-progress")
async def my_yearly_progress(payload: CurrentUser, db: DB):
    rows = await repository.get_yearly_progress(db, int(payload["sub"]))
    return ok(rows)


@router.get("/activities/{activity_id}")
async def my_activity_detail(activity_id: int, payload: CurrentUser, db: DB):
    from fastapi import HTTPException, status
    row = await repository.get_activity_by_id(db, int(payload["sub"]), activity_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found")
    return ok(_activity_detail_dict(row))


@router.get("/activities/{activity_id}/stream")
async def my_activity_stream(activity_id: int, payload: CurrentUser, db: DB):
    from fastapi import HTTPException, status
    row = await repository.get_activity_by_id(db, int(payload["sub"]), activity_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found")
    stream = await repository.get_activity_stream(db, activity_id)
    if stream is None:
        return ok(None)
    return ok({
        "activity_id": stream.activity_id,
        "channels": stream.channels,
        "sample_count": stream.sample_count,
        "fetched_at": stream.fetched_at.isoformat(),
    })


@router.post("/activities/import-files")
async def my_activities_import_files(
    payload: CurrentUser,
    db: DB,
    files: list[UploadFile] = File(...),
):
    result = await service.queue_activity_file_import(db, int(payload["sub"]), int(payload["sub"]), files)
    return ok(result)


@router.get("/import-jobs/{job_id}")
async def my_import_job(job_id: int, payload: CurrentUser, db: DB):
    from fastapi import HTTPException, status

    job = await repository.get_sync_job(db, job_id)
    if not job or job.user_id != int(payload["sub"]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Import job not found")
    progress = service.get_import_job_progress(job_id)
    return ok({**_job_dict(job), "progress": progress})


@router.get("/training-summary")
async def my_training_summary(
    payload: CurrentUser,
    db: DB,
    weeks: Annotated[int, Query(ge=1, le=52)] = 16,
):
    rows = await repository.get_weekly_training_summary(db, int(payload["sub"]), weeks)
    return ok([_weekly_summary_dict(r) for r in rows])


# ── Admin: sync all athletes ───────────────────────────────────────────────────

@router.post("/sync-all")
async def sync_all_athletes(body: TriggerSyncIn, payload: AdminUser, db: DB):
    from sqlalchemy import select
    from app.modules.athletes.models import AthleteProfile
    from app.modules.auth.models import User, UserRole
    result = await db.execute(
        select(AthleteProfile.user_id)
        .join(User, AthleteProfile.user_id == User.id)
        .where(User.role == UserRole.athlete)
    )
    user_ids = [row[0] for row in result.fetchall()]
    jobs = []
    for uid in user_ids:
        try:
            job = await service.trigger_sync(
                db, uid, int(payload["sub"]), body.services, bypass_rate_limit=True
            )
            jobs.append({"user_id": uid, "job_id": job.id, "status": "dispatched"})
        except Exception as exc:
            jobs.append({"user_id": uid, "job_id": None, "status": str(exc)})
    return ok(jobs)


# ── Admin: manage a specific athlete's integrations ───────────────────────────

@router.get("/{user_id}/credentials")
async def admin_get_credentials(user_id: int, _: AdminUser, db: DB):
    creds = await service.get_credentials(db, user_id)
    return ok(creds)


@router.put("/{user_id}/credentials/garmin")
async def admin_save_garmin(user_id: int, body: GarminCredentialIn, payload: AdminUser, db: DB):
    await service.save_garmin_credentials(db, user_id, body.email, body.password)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "garmin"))


@router.post("/{user_id}/credentials/garmin/verify")
async def admin_verify_garmin(user_id: int, _: AdminUser, db: DB):
    result = await service.verify_garmin(db, user_id)
    if isinstance(result, dict) and result.get("mfa_required"):
        return result  # {"mfa_required": True, "session_id": "..."}
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "garmin"))


@router.post("/{user_id}/credentials/garmin/mfa")
async def admin_complete_garmin_mfa(user_id: int, body: GarminMfaIn, _: AdminUser, db: DB):
    """Submit the OTP code to finish a pending Garmin MFA login (admin path)."""
    await service.complete_garmin_mfa(db, user_id, body.session_id, body.code)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "garmin"))


@router.put("/{user_id}/credentials/intervals_icu")
async def admin_save_intervals(
    user_id: int, body: IntervalsCredentialIn, _: AdminUser, db: DB
):
    await service.save_intervals_credentials(db, user_id, body.athlete_id, body.api_key)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "intervals_icu"))


@router.post("/{user_id}/credentials/intervals_icu/verify")
async def admin_verify_intervals(user_id: int, _: AdminUser, db: DB):
    await service.verify_intervals(db, user_id)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "intervals_icu"))


@router.put("/{user_id}/credentials/instagram")
async def admin_save_instagram(user_id: int, body: InstagramCredentialIn, payload: AdminUser, db: DB):
    await service.save_instagram_credentials(
        db, user_id, body.email, password=body.password, session_data=body.session_data
    )
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "instagram"))


@router.post("/{user_id}/credentials/instagram/session")
async def admin_save_instagram_session(
    user_id: int, body: InstagramSessionIn, _: AdminUser, db: DB
):
    """Admin: upload Instagram session data for a user."""
    await service.save_instagram_credentials(
        db, user_id, body.email, session_data=body.session_data
    )
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "instagram"))


@router.post("/{user_id}/credentials/instagram/verify")
async def admin_verify_instagram(user_id: int, _: AdminUser, db: DB):
    await service.verify_instagram(db, user_id)
    creds = await service.get_credentials(db, user_id)
    return ok(next(c for c in creds if c["service"] == "instagram"))


@router.delete("/{user_id}/credentials/{service_name}", status_code=204)
async def admin_disconnect_credential(user_id: int, service_name: str, _: AdminUser, db: DB):
    from fastapi import HTTPException, status as http_status
    if service_name not in ("garmin", "intervals_icu", "instagram"):
        raise HTTPException(http_status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown service")
    await repository.delete_credential(db, user_id, service_name)


@router.get("/{user_id}/sync-config")
async def admin_get_sync_config(user_id: int, _: AdminUser, db: DB):
    config = await service.get_sync_config(db, user_id)
    return ok({
        "user_id": config.user_id,
        "max_syncs_per_hour": config.max_syncs_per_hour,
        "cooldown_seconds": config.cooldown_seconds,
        "intervals_sync_from": config.intervals_sync_from,
        "garmin_sync_from": config.garmin_sync_from,
        "last_intervals_sync_at": config.last_intervals_sync_at,
        "last_garmin_sync_at": config.last_garmin_sync_at,
    })


@router.patch("/{user_id}/sync-config")
async def admin_update_sync_config(
    user_id: int, body: SyncConfigUpdate, _: AdminUser, db: DB
):
    config = await service.update_sync_config(db, user_id, body)
    return ok({
        "user_id": config.user_id,
        "max_syncs_per_hour": config.max_syncs_per_hour,
        "cooldown_seconds": config.cooldown_seconds,
        "intervals_sync_from": config.intervals_sync_from,
        "garmin_sync_from": config.garmin_sync_from,
        "last_intervals_sync_at": config.last_intervals_sync_at,
        "last_garmin_sync_at": config.last_garmin_sync_at,
    })


@router.post("/{user_id}/sync")
async def admin_trigger_sync(user_id: int, body: TriggerSyncIn, payload: AdminUser, db: DB):
    job = await service.trigger_sync(
        db, user_id, int(payload["sub"]), body.services,
        bypass_rate_limit=True,
        lookback_days=body.lookback_days,
    )
    return ok(_job_dict(job))


@router.post("/{user_id}/sync-direct")
async def admin_sync_direct(user_id: int, body: TriggerSyncIn, payload: AdminUser, db: DB):
    """Run sync inline (no Celery). Returns the completed job immediately.
    Use this when the Celery worker is not running (e.g. in development).
    """
    job = await service.sync_inline(
        db, user_id, int(payload["sub"]), body.services,
        lookback_days=body.lookback_days,
    )
    # Invalidate cached data so the UI sees fresh results
    return ok(_job_dict(job))


@router.get("/{user_id}/sync-jobs")
async def admin_sync_jobs(user_id: int, _: AdminUser, db: DB):
    await repository.expire_stale_jobs(db, user_id)
    jobs = await repository.list_sync_jobs(db, user_id)
    return ok([_job_dict(j) for j in jobs])


@router.post("/{user_id}/sync-jobs/{job_id}/cancel")
async def admin_cancel_sync_job(user_id: int, job_id: int, _: AdminUser, db: DB):
    from fastapi import HTTPException, status
    job = await repository.cancel_sync_job(db, job_id, user_id)
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sync job not found")
    return ok(_job_dict(job))


@router.get("/{user_id}/activities/export")
async def admin_activities_export(
    user_id: int,
    payload: CurrentUser,
    db: DB,
    start_date: Annotated[str, Query()],
    end_date: Annotated[str, Query()],
):
    from datetime import date as _date

    await ensure_athlete_read(payload, user_id, db)
    start = _date.fromisoformat(start_date)
    end = _date.fromisoformat(end_date)
    archive, filename = await service.export_activities_zip(db, user_id, start, end)
    return StreamingResponse(
        iter([archive]),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{user_id}/activities/{activity_id}")
async def admin_activity_detail(user_id: int, activity_id: int, payload: CurrentUser, db: DB):
    from fastapi import HTTPException, status
    await ensure_athlete_read(payload, user_id, db)
    row = await repository.get_activity_by_id(db, user_id, activity_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found")
    return ok(_activity_detail_dict(row))


@router.get("/{user_id}/activities/{activity_id}/stream")
async def admin_activity_stream(user_id: int, activity_id: int, payload: CurrentUser, db: DB):
    from fastapi import HTTPException, status
    await ensure_athlete_read(payload, user_id, db)
    row = await repository.get_activity_by_id(db, user_id, activity_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found")
    stream = await repository.get_activity_stream(db, activity_id)
    if stream is None:
        return ok(None)
    return ok({
        "activity_id": stream.activity_id,
        "channels": stream.channels,
        "sample_count": stream.sample_count,
        "fetched_at": stream.fetched_at.isoformat(),
    })


@router.delete("/{user_id}/activities/{activity_id}", status_code=204)
async def admin_delete_activity(user_id: int, activity_id: int, _: AdminUser, db: DB):
    """Delete an athlete's activity (admin only), keeping a sync tombstone."""
    from fastapi import HTTPException, status
    deleted = await repository.delete_activity(db, user_id, activity_id)
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Activity not found")


@router.get("/{user_id}/activities")
async def admin_activities(
    user_id: int,
    payload: CurrentUser,
    db: DB,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=500)] = 20,
    source: Annotated[str | None, Query()] = None,
    start_date: Annotated[str | None, Query()] = None,
    end_date: Annotated[str | None, Query()] = None,
):
    from datetime import date as _date
    await ensure_athlete_read(payload, user_id, db)
    sd = _date.fromisoformat(start_date) if start_date else None
    ed = _date.fromisoformat(end_date) if end_date else None
    rows, total = await repository.list_activities(db, user_id, page, per_page, source, sd, ed)
    return {
        "data": [_activity_dict(r) for r in rows],
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


@router.get("/{user_id}/activities/export")
async def admin_activities_export(
    user_id: int,
    _: AdminUser,
    db: DB,
    start_date: Annotated[str, Query()],
    end_date: Annotated[str, Query()],
):
    from datetime import date as _date

    start = _date.fromisoformat(start_date)
    end = _date.fromisoformat(end_date)
    archive, filename = await service.export_activities_zip(db, user_id, start, end)
    return StreamingResponse(
        iter([archive]),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/{user_id}/activities/import-files")
async def admin_activities_import_files(
    user_id: int,
    _: AdminUser,
    db: DB,
    files: list[UploadFile] = File(...),
):
    result = await service.queue_activity_file_import(db, user_id, user_id, files)
    return ok(result)


@router.get("/{user_id}/import-jobs/{job_id}")
async def admin_import_job(user_id: int, job_id: int, _: AdminUser, db: DB):
    from fastapi import HTTPException, status

    job = await repository.get_sync_job(db, job_id)
    if not job or job.user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Import job not found")
    progress = service.get_import_job_progress(job_id)
    return ok({**_job_dict(job), "progress": progress})


@router.get("/{user_id}/training-summary")
async def admin_training_summary(
    user_id: int,
    payload: CurrentUser,
    db: DB,
    weeks: Annotated[int, Query(ge=1, le=52)] = 16,
):
    await ensure_athlete_read(payload, user_id, db)
    rows = await repository.get_weekly_training_summary(db, user_id, weeks)
    return ok([_weekly_summary_dict(r) for r in rows])




# ── Serialization helpers ──────────────────────────────────────────────────────

def _job_dict(j) -> dict:
    return {
        "id": j.id,
        "user_id": j.user_id,
        "triggered_by": j.triggered_by,
        "service": j.service,
        "status": j.status,
        "started_at": j.started_at,
        "completed_at": j.completed_at,
        "records_synced": j.records_synced,
        "error_message": j.error_message,
        "created_at": j.created_at,
    }


def _activity_dict(r) -> dict:
    return {
        "id": r.id,
        "source": r.source,
        "sources": r.sources,
        "external_id": r.external_id,
        "date": r.date,
        "name": r.name,
        "activity_type": r.activity_type,
        "moving_time_seconds": r.moving_time_seconds,
        "distance_meters": float(r.distance_meters) if r.distance_meters else None,
        "avg_power_watts": float(r.avg_power_watts) if r.avg_power_watts else None,
        "normalized_power_watts": float(r.normalized_power_watts) if r.normalized_power_watts else None,
        "avg_heart_rate": float(r.avg_heart_rate) if r.avg_heart_rate else None,
        "training_load": float(r.training_load) if r.training_load else None,
        "intensity_factor": float(r.intensity_factor) if r.intensity_factor else None,
        "efficiency_factor": float(r.efficiency_factor) if r.efficiency_factor else None,
        "kilojoules": float(r.kilojoules) if r.kilojoules else None,
        "synced_at": r.synced_at,
        "raw_data": r.raw_data,
    }


def _activity_detail_dict(r) -> dict:
    return {
        **_activity_dict(r),
        "source_external_ids": r.source_external_ids,
        "raw_data": r.raw_data,
        "created_at": r.created_at,
    }


def _weekly_summary_dict(r: dict) -> dict:
    data = {
        "week_start": r["week_start"].isoformat() if hasattr(r["week_start"], "isoformat") else r["week_start"],
        "total_tss": float(r["total_tss"]) if r["total_tss"] else 0.0,
        "total_distance_m": float(r["total_distance_m"]) if r["total_distance_m"] else 0.0,
        "total_seconds": int(r["total_seconds"]) if r["total_seconds"] else 0,
        "activity_count": int(r["activity_count"]),
    }
    # Per-sport breakdown (cycling / running / strength / swimming / other)
    for sport in ("cycling", "running", "strength", "swimming", "other"):
        data[f"tss_{sport}"] = float(r.get(f"tss_{sport}") or 0.0)
        data[f"distance_{sport}"] = float(r.get(f"distance_{sport}") or 0.0)
        data[f"seconds_{sport}"] = int(r.get(f"seconds_{sport}") or 0)
        data[f"count_{sport}"] = int(r.get(f"count_{sport}") or 0)
    return data
