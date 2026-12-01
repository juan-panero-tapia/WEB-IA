"""
Reports router — all PDF generation endpoints.

Each report type has its own generator module under reports/generators/.
Endpoints return application/pdf as an inline or attachment download.

Routes (prefixed with /reports):
  GET /reports/training/overview?days=90       Own training overview PDF
  GET /reports/training/activity/{id}          Own activity detail PDF
  GET /reports/form/fitness?days=90            Own fitness/form PDF
  GET /reports/form/fitness-visual?days=90     Own fitness/form visual PDF
  GET /reports/sleep?days=30                   Own sleep report PDF
  GET /reports/wellness?days=30                Own wellness PDF

  GET /reports/training/overview/{user_id}?days=90   Admin: athlete training overview
  GET /reports/training/activity/{user_id}/{id}      Admin: athlete activity detail
  GET /reports/form/fitness/{user_id}?days=90        Admin: athlete fitness
  GET /reports/form/fitness-visual/{user_id}?days=90 Admin: athlete fitness visual
  GET /reports/sleep/{user_id}?days=30               Admin: athlete sleep
  GET /reports/wellness/{user_id}?days=30            Admin: athlete wellness

  GET /reports/history                         Own report history
  GET /reports/history/{user_id}               Admin: athlete report history
"""

import asyncio
import io
import logging
import os
from datetime import datetime, timezone
from functools import partial
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import CurrentUser, DB, ensure_athlete_read
from app.modules.athletes.models import AthleteProfile
from app.modules.reports import repository
from app.modules.reports.generators import (
    activity_detail,
    comparison_report,
    fitness_report,
    fitness_visual_report,
    power_curve_report,
    sleep_report,
    training_overview,
    wellness_report,
    workout_analysis,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/reports", tags=["reports"])


def _detect_report_library_dir() -> Path:
    env_path = os.environ.get("REPORT_LIBRARY_DIR")
    if env_path:
        return Path(env_path)

    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "cycling-data" / "@informes"
        if candidate.exists():
            return candidate

    fallback_candidates = [
        Path("/app/cycling-data/@informes"),
        Path.cwd() / "cycling-data" / "@informes",
    ]
    for candidate in fallback_candidates:
        if candidate.exists():
            return candidate

    return Path("/app/cycling-data/@informes")


_REPORT_LIBRARY_DIR = _detect_report_library_dir()
_REPORT_LIBRARY_CONFIG = [
    {
        "slug": "gran-fondo-durabilidad",
        "title": "Gran fondo y durabilidad",
        "description": "Diagnóstico estratégico de resistencia, durabilidad y salud para rutas de 5-6 horas.",
        "prefix": "informe-gran-fondo-durabilidad-",
    },
    {
        "slug": "ciclocross",
        "title": "Ciclocross",
        "description": "Análisis del perfil actual aplicado a la temporada de CX y sus limitantes específicos.",
        "prefix": "informe-ciclocross-",
    },
    {
        "slug": "diagnostico-global",
        "title": "Diagnóstico global",
        "description": "Síntesis profesional de trayectoria, fortalezas, debilidades y orientación dual fondo/CX.",
        "prefix": "informe-diagnostico-global-",
    },
]


# ── Helper ─────────────────────────────────────────────────────────────────────

async def _get_display_name(db: AsyncSession, user_id: int) -> str:
    profile = await db.scalar(
        select(AthleteProfile).where(AthleteProfile.user_id == user_id)
    )
    if profile:
        return f"{profile.first_name} {profile.last_name}".strip()
    return f"Usuario #{user_id}"


def _pdf_response(pdf_bytes: bytes, filename: str) -> StreamingResponse:
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def _run_in_thread(fn, *args, **kwargs):
    """Run a synchronous-heavy generator in a thread pool so we don't block the event loop."""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, partial(fn, *args, **kwargs))


def _latest_report_file(prefix: str, suffix: str, *, premium: bool | None = None) -> Path | None:
    candidates = []
    for path in _REPORT_LIBRARY_DIR.glob(f"{prefix}*{suffix}"):
        is_premium = path.name.endswith("-premium.pdf")
        if premium is True and not is_premium:
            continue
        if premium is False and is_premium:
            continue
        candidates.append(path)
    if not candidates:
        return None
    return max(candidates, key=lambda p: p.stat().st_mtime)


def _extract_summary(md_path: Path | None) -> list[str]:
    if md_path is None or not md_path.exists():
        return []
    lines = md_path.read_text(encoding="utf-8").splitlines()
    summary: list[str] = []
    in_summary = False
    for raw in lines:
        line = raw.strip()
        if line.startswith("## "):
            if in_summary:
                break
            in_summary = line.lower() == "## resumen ejecutivo"
            continue
        if in_summary and line.startswith("- "):
            summary.append(line[2:].strip())
    return summary[:6]


def _asset_payload(path: Path | None, kind: str) -> dict | None:
    if path is None or not path.exists():
        return None
    return {
        "kind": kind,
        "filename": path.name,
        "url": f"/api/v1/reports/library/download/{path.name}",
        "updated_at": datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).isoformat(),
    }


def _report_library_payload() -> list[dict]:
    items: list[dict] = []
    for config in _REPORT_LIBRARY_CONFIG:
        md_path = _latest_report_file(config["prefix"], ".md")
        pdf_path = _latest_report_file(config["prefix"], ".pdf", premium=False)
        premium_path = _latest_report_file(config["prefix"], ".pdf", premium=True)
        if not any((md_path, pdf_path, premium_path)):
            continue
        items.append(
            {
                "slug": config["slug"],
                "title": config["title"],
                "description": config["description"],
                "summary": _extract_summary(md_path),
                "files": {
                    "markdown": _asset_payload(md_path, "markdown"),
                    "pdf": _asset_payload(pdf_path, "pdf"),
                    "premium": _asset_payload(premium_path, "premium"),
                },
            }
        )
    return items


def _resolve_library_file(filename: str) -> Path:
    path = (_REPORT_LIBRARY_DIR / filename).resolve()
    root = _REPORT_LIBRARY_DIR.resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Archivo no encontrado") from exc
    if not path.exists() or not path.is_file() or path.suffix not in {".pdf", ".md"}:
        raise HTTPException(status_code=404, detail="Archivo no encontrado")
    return path


# ── Training: overview ─────────────────────────────────────────────────────────

@router.get("/training/overview")
async def my_training_overview(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=365)] = 90,
):
    user_id = int(payload["sub"])
    name    = await _get_display_name(db, user_id)
    data    = await training_overview.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, user_id, "training_overview", period_days=days)
    await db.commit()
    return _pdf_response(data, f"training_overview_{days}d.pdf")


@router.get("/training/overview/{user_id}")
async def athlete_training_overview(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=365)] = 90,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    data = await training_overview.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, generated_by, "training_overview", period_days=days)
    await db.commit()
    return _pdf_response(data, f"training_overview_{user_id}_{days}d.pdf")


# ── Training: activity detail ──────────────────────────────────────────────────

@router.get("/training/activity/{activity_id}")
async def my_activity_detail(
    activity_id: int,
    db: DB,
    payload: CurrentUser,
):
    user_id = int(payload["sub"])
    name    = await _get_display_name(db, user_id)
    data    = await activity_detail.generate(db, user_id, activity_id, name)
    await repository.log_report(db, user_id, user_id, "activity_detail", activity_id=activity_id)
    await db.commit()
    return _pdf_response(data, f"activity_{activity_id}.pdf")


@router.get("/training/activity/{user_id}/{activity_id}")
async def athlete_activity_detail(
    user_id: int,
    activity_id: int,
    db: DB,
    payload: CurrentUser,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    data = await activity_detail.generate(db, user_id, activity_id, name)
    await repository.log_report(db, user_id, generated_by, "activity_detail", activity_id=activity_id)
    await db.commit()
    return _pdf_response(data, f"activity_{user_id}_{activity_id}.pdf")


# ── Training: workout analysis by date ────────────────────────────────────────

@router.get("/training/workout-analysis")
async def my_workout_analysis(
    db: DB,
    payload: CurrentUser,
    date: Annotated[str, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    ftp: Annotated[int, Query(ge=100, le=500)] = 210,
):
    """
    Genera el PDF de análisis completo (series, subidas, PMC) para una fecha.
    Usa la actividad sincronizada del usuario y sus datos de streams/PMC en BD.
    """
    user_id = int(payload["sub"])
    try:
        target, activities, pmc_data, stream, power_curve_context = await workout_analysis.load_workout_analysis_data_from_db(
            db,
            user_id,
            target_date=date,
        )
        name = await _get_display_name(db, user_id)
        data = await _run_in_thread(
            workout_analysis.generate_workout_pdf_from_data,
            name,
            target,
            activities,
            pmc_data,
            stream,
            ftp=ftp,
            power_curve_context=power_curve_context,
        )
    except RuntimeError as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail=str(e))
    activity_id = target.get("id")
    if isinstance(activity_id, int):
        await repository.log_report(db, user_id, user_id, "workout_analysis", activity_id=activity_id)
        await db.commit()
    return _pdf_response(data, f"analisis-completo-{date}.pdf")


@router.get("/training/workout-analysis/{user_id}")
async def athlete_workout_analysis(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    date: Annotated[str, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    ftp: Annotated[int, Query(ge=100, le=500)] = 210,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    try:
        target, activities, pmc_data, stream, power_curve_context = await workout_analysis.load_workout_analysis_data_from_db(
            db,
            user_id,
            target_date=date,
        )
        name = await _get_display_name(db, user_id)
        data = await _run_in_thread(
            workout_analysis.generate_workout_pdf_from_data,
            name,
            target,
            activities,
            pmc_data,
            stream,
            ftp=ftp,
            power_curve_context=power_curve_context,
        )
    except RuntimeError as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail=str(e))
    activity_id = target.get("id")
    if isinstance(activity_id, int):
        await repository.log_report(db, user_id, generated_by, "workout_analysis", activity_id=activity_id)
        await db.commit()
    return _pdf_response(data, f"analisis-completo-{user_id}-{date}.pdf")


# ── Form: fitness/PMC ──────────────────────────────────────────────────────────

_INTERVALS_STALE_HOURS = 12  # auto-sync Intervals.icu if data is older than this


async def _maybe_sync_intervals(db: AsyncSession, user_id: int) -> None:
    """Trigger an Intervals.icu sync before generating the fitness report if data is stale.

    Stale = last_intervals_sync_at is NULL or older than _INTERVALS_STALE_HOURS.
    Errors are swallowed so the report still generates even if sync fails.
    """
    from app.modules.integrations import repository as int_repo, service as int_svc
    try:
        config = await int_repo.get_or_create_sync_config(db, user_id)
        now = datetime.now(timezone.utc)
        last_sync = config.last_intervals_sync_at
        stale = (
            last_sync is None
            or (now - last_sync).total_seconds() > _INTERVALS_STALE_HOURS * 3600
        )
        if stale:
            logger.info(
                "fitness_report: Intervals.icu data stale for user %s "
                "(last_sync=%s) — triggering auto-sync",
                user_id, last_sync,
            )
            # Use a fresh session so the sync's own commits don't collide
            from app.core.database import AsyncSessionLocal
            async with AsyncSessionLocal() as sync_db:
                await int_svc.sync_intervals(sync_db, user_id)
            logger.info("fitness_report: auto-sync completed for user %s", user_id)
    except Exception:
        logger.exception(
            "fitness_report: auto-sync failed for user %s — generating from cached data",
            user_id,
        )


@router.get("/form/fitness")
async def my_fitness_report(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=730)] = 90,
):
    user_id = int(payload["sub"])
    await _maybe_sync_intervals(db, user_id)
    name    = await _get_display_name(db, user_id)
    data    = await fitness_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, user_id, "fitness", period_days=days)
    await db.commit()
    return _pdf_response(data, f"fitness_{days}d.pdf")


@router.get("/form/fitness/{user_id}")
async def athlete_fitness_report(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=730)] = 90,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    await _maybe_sync_intervals(db, user_id)
    name = await _get_display_name(db, user_id)
    data = await fitness_visual_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, generated_by, "fitness", period_days=days)
    await db.commit()
    return _pdf_response(data, f"fitness_{user_id}_{days}d.pdf")


@router.get("/form/fitness-visual")
async def my_fitness_visual_report(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=730)] = 90,
):
    user_id = int(payload["sub"])
    await _maybe_sync_intervals(db, user_id)
    name = await _get_display_name(db, user_id)
    data = await fitness_visual_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, user_id, "fitness_visual", period_days=days)
    await db.commit()
    return _pdf_response(data, f"fitness_visual_{days}d.pdf")


@router.get("/form/fitness-visual/{user_id}")
async def athlete_fitness_visual_report(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=730)] = 90,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    await _maybe_sync_intervals(db, user_id)
    name = await _get_display_name(db, user_id)
    data = await fitness_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, generated_by, "fitness_visual", period_days=days)
    await db.commit()
    return _pdf_response(data, f"fitness_visual_{user_id}_{days}d.pdf")


@router.get("/form/power-curve")
async def my_power_curve_report(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=3650)] = 90,
):
    user_id = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    data = await power_curve_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, user_id, "power_curve", period_days=days)
    await db.commit()
    return _pdf_response(data, f"power_curve_{days}d.pdf")


@router.get("/form/power-curve/{user_id}")
async def athlete_power_curve_report(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=3650)] = 90,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    data = await power_curve_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, generated_by, "power_curve", period_days=days)
    await db.commit()
    return _pdf_response(data, f"power_curve_{user_id}_{days}d.pdf")


# ── Sleep ──────────────────────────────────────────────────────────────────────

@router.get("/sleep")
async def my_sleep_report(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=365)] = 30,
):
    user_id = int(payload["sub"])
    name    = await _get_display_name(db, user_id)
    data    = await sleep_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, user_id, "sleep", period_days=days)
    await db.commit()
    return _pdf_response(data, f"sleep_{days}d.pdf")


@router.get("/sleep/{user_id}")
async def athlete_sleep_report(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=365)] = 30,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    data = await sleep_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, generated_by, "sleep", period_days=days)
    await db.commit()
    return _pdf_response(data, f"sleep_{user_id}_{days}d.pdf")


# ── Wellness ───────────────────────────────────────────────────────────────────

@router.get("/wellness")
async def my_wellness_report(
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=365)] = 30,
):
    user_id = int(payload["sub"])
    name    = await _get_display_name(db, user_id)
    data    = await wellness_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, user_id, "wellness", period_days=days)
    await db.commit()
    return _pdf_response(data, f"wellness_{days}d.pdf")


@router.get("/wellness/{user_id}")
async def athlete_wellness_report(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    days: Annotated[int, Query(ge=7, le=365)] = 30,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    data = await wellness_report.generate(db, user_id, days, name)
    await repository.log_report(db, user_id, generated_by, "wellness", period_days=days)
    await db.commit()
    return _pdf_response(data, f"wellness_{user_id}_{days}d.pdf")


@router.get("/library")
async def report_library(
    payload: CurrentUser,
):
    """Return curated report files generated outside the API pipeline."""
    _ = payload
    return {"data": _report_library_payload()}


@router.get("/library/{user_id}")
async def athlete_report_library(
    user_id: int,
    payload: CurrentUser,
    db: DB,
):
    """Admin/coach variant kept for UI symmetry; curated library is shared for now."""
    await ensure_athlete_read(payload, user_id, db)
    _ = user_id
    return {"data": _report_library_payload()}


@router.get("/library/download/{filename:path}")
async def report_library_download(
    filename: str,
    payload: CurrentUser,
):
    _ = payload
    path = _resolve_library_file(filename)
    media_type = "application/pdf" if path.suffix == ".pdf" else "text/markdown; charset=utf-8"
    return FileResponse(path, media_type=media_type, filename=path.name)


@router.get("/library/download/{user_id}/{filename:path}")
async def athlete_report_library_download(
    user_id: int,
    filename: str,
    payload: CurrentUser,
    db: DB,
):
    await ensure_athlete_read(payload, user_id, db)
    _ = user_id
    path = _resolve_library_file(filename)
    media_type = "application/pdf" if path.suffix == ".pdf" else "text/markdown; charset=utf-8"
    return FileResponse(path, media_type=media_type, filename=path.name)


# ── Training: comparison (alto volumen) ───────────────────────────────────────

@router.get("/training/comparison")
async def my_comparison_report(
    db: DB,
    payload: CurrentUser,
    date: Annotated[str, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    kj_min: Annotated[int, Query(ge=500, le=5000)] = 1700,
    ftp: Annotated[int, Query(ge=100, le=500)] = 210,
):
    """
    Genera PDF comparativo de sesiones de alto volumen (>= kj_min).
    Toma la actividad de 'date' como referencia y la compara con las
    sesiones similares anteriores del mismo usuario.
    """
    user_id = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    today, rides = await comparison_report.load_data(db, user_id, date, kj_min=kj_min)
    if not rides:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail=f"No se encontraron sesiones con >= {kj_min} kJ")
    data = await _run_in_thread(
        comparison_report.generate, name, today, rides, ftp=ftp, kj_min=kj_min
    )
    activity_id = today["id"] if today else None
    if isinstance(activity_id, int):
        await repository.log_report(db, user_id, user_id, "comparison", activity_id=activity_id)
        await db.commit()
    return _pdf_response(data, f"comparacion-alto-volumen-{date}.pdf")


@router.get("/training/comparison/{user_id}")
async def athlete_comparison_report(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    date: Annotated[str, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")],
    kj_min: Annotated[int, Query(ge=500, le=5000)] = 1700,
    ftp: Annotated[int, Query(ge=100, le=500)] = 210,
):
    await ensure_athlete_read(payload, user_id, db)
    generated_by = int(payload["sub"])
    name = await _get_display_name(db, user_id)
    today, rides = await comparison_report.load_data(db, user_id, date, kj_min=kj_min)
    if not rides:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail=f"No se encontraron sesiones con >= {kj_min} kJ")
    data = await _run_in_thread(
        comparison_report.generate, name, today, rides, ftp=ftp, kj_min=kj_min
    )
    activity_id = today["id"] if today else None
    if isinstance(activity_id, int):
        await repository.log_report(db, user_id, generated_by, "comparison", activity_id=activity_id)
        await db.commit()
    return _pdf_response(data, f"comparacion-alto-volumen-{user_id}-{date}.pdf")


# ── Report history ─────────────────────────────────────────────────────────────

@router.get("/history")
async def my_report_history(
    db: DB,
    payload: CurrentUser,
):
    """Return the current user's last 50 generated reports."""
    user_id = int(payload["sub"])
    logs = await repository.list_report_logs(db, user_id)
    return {
        "data": [
            {
                "id":           log.id,
                "report_type":  log.report_type,
                "period_days":  log.period_days,
                "activity_id":  log.activity_id,
                "generated_at": log.generated_at.isoformat(),
            }
            for log in logs
        ]
    }


@router.get("/history/{user_id}")
async def athlete_report_history(
    user_id: int,
    db: DB,
    payload: CurrentUser,
):
    """Admin/coach: return the last 50 generated reports for a given athlete."""
    await ensure_athlete_read(payload, user_id, db)
    logs = await repository.list_report_logs(db, user_id)
    return {
        "data": [
            {
                "id":           log.id,
                "report_type":  log.report_type,
                "period_days":  log.period_days,
                "activity_id":  log.activity_id,
                "generated_at": log.generated_at.isoformat(),
            }
            for log in logs
        ]
    }
