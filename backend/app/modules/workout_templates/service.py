import logging

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import ensure_coach_of_athlete
from app.modules.integrations import repository as integrations_repository
from app.modules.integrations import service as integrations_service
from app.modules.workout_templates.models import WorkoutTemplate
from app.modules.workout_templates.schemas import WorkoutTemplateIn

logger = logging.getLogger(__name__)


def _to_dict(row: WorkoutTemplate) -> dict:
    return {
        "id": row.id,
        "owner_user_id": row.owner_user_id,
        "name": row.name,
        "category": row.category,
        "sport_type": row.sport_type,
        "description": row.description,
        "duration_seconds": row.duration_seconds,
        "planned_tss": float(row.planned_tss) if row.planned_tss is not None else None,
        "structure": row.structure,
        "is_active": row.is_active,
    }


async def list_templates(
    db: AsyncSession,
    user_id: int,
    category: str | None = None,
    search: str | None = None,
) -> list[dict]:
    """Plantillas globales + las propias, ordenadas por categoría y nombre."""
    stmt = select(WorkoutTemplate).where(
        WorkoutTemplate.is_active.is_(True),
        or_(
            WorkoutTemplate.owner_user_id.is_(None),
            WorkoutTemplate.owner_user_id == user_id,
        ),
    )
    if category:
        stmt = stmt.where(WorkoutTemplate.category == category)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(WorkoutTemplate.name.ilike(pattern))
    stmt = stmt.order_by(WorkoutTemplate.category, WorkoutTemplate.name)
    rows = (await db.execute(stmt)).scalars().all()
    return [_to_dict(row) for row in rows]


async def create_template(db: AsyncSession, user_id: int, body: WorkoutTemplateIn) -> dict:
    structure = dict(body.structure)
    structure.setdefault("name", body.name[:80])
    row = WorkoutTemplate(
        owner_user_id=user_id,
        name=body.name,
        category=body.category,
        sport_type=body.sport_type,
        description=body.description,
        duration_seconds=body.duration_seconds,
        planned_tss=body.planned_tss,
        structure=structure,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _to_dict(row)


async def delete_template(db: AsyncSession, user_id: int, template_id: int) -> None:
    row = await db.scalar(
        select(WorkoutTemplate).where(
            WorkoutTemplate.id == template_id,
            WorkoutTemplate.owner_user_id == user_id,
        )
    )
    if row is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Plantilla no encontrada (solo puedes borrar las tuyas)",
        )
    await db.delete(row)
    await db.commit()


async def _rollback_workout(db: AsyncSession, user_id: int, workout_id: str) -> None:
    """Si falla la programación, intenta no dejar un workout huérfano en Garmin."""
    if not workout_id:
        return
    try:
        await integrations_service.delete_garmin_workout_for_user(db, user_id, workout_id)
    except Exception:  # best effort: el error original es el que importa
        logger.warning("No se pudo deshacer el workout %s en Garmin", workout_id)


async def prescribe_template(
    db: AsyncSession,
    actor: dict,
    template_id: int,
    scheduled_date,
    athlete_id: int | None = None,
) -> dict:
    """Crea el workout en Garmin del atleta destino, le pone TSS y lo programa."""
    actor_id = int(actor["sub"])
    role = actor.get("role", "")

    if role not in ("admin", "self_coached", "coach"):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Tu rol no permite prescribir entrenamientos",
        )

    target_id = athlete_id or actor_id
    if target_id != actor_id:
        if role == "self_coached":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Solo puedes prescribir entrenamientos para ti mismo",
            )
        await ensure_coach_of_athlete(actor, target_id, db)

    row = await db.scalar(
        select(WorkoutTemplate).where(
            WorkoutTemplate.id == template_id,
            WorkoutTemplate.is_active.is_(True),
            or_(
                WorkoutTemplate.owner_user_id.is_(None),
                WorkoutTemplate.owner_user_id == actor_id,
            ),
        )
    )
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plantilla no encontrada")

    structure = dict(row.structure or {})
    structure["name"] = row.name[:80]

    workout_id = ""
    try:
        created = await integrations_service.create_garmin_workout(db, target_id, structure)
        workout_id = str(created.get("workout_id") or "")
        if not workout_id:
            raise RuntimeError("Garmin no devolvió workout_id")
        await integrations_service.set_garmin_workout_planned_tss(
            db,
            target_id,
            workout_id,
            float(row.planned_tss) if row.planned_tss is not None else None,
            name=row.name,
        )
        await integrations_service.schedule_garmin_workout_for_user(
            db, target_id, workout_id, scheduled_date.isoformat()
        )
        # El calendario de Garmin puede tardar en reflejar la programación:
        # dejamos una entrada local para que la sesión aparezca ya en su día.
        await integrations_repository.upsert_schedule_override(
            db,
            target_id,
            workout_id,
            scheduled_date,
            hidden=True,
            moved_to_date=scheduled_date,
        )
    except HTTPException as exc:
        logger.error(
            "prescribe_template failed user=%s template=%s: %s",
            target_id,
            template_id,
            exc.detail,
        )
        await _rollback_workout(db, target_id, workout_id)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            f"No se pudo programar en Garmin: {exc.detail}",
        )
    except Exception as exc:  # credenciales, red, respuesta inesperada…
        logger.exception(
            "prescribe_template unexpected error user=%s template=%s", target_id, template_id
        )
        await _rollback_workout(db, target_id, workout_id)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            f"No se pudo programar en Garmin: {exc}",
        )

    return {
        "workout_id": workout_id,
        "name": row.name,
        "sport_type": row.sport_type,
        "athlete_id": target_id,
        "estimated_duration_seconds": created.get("estimated_duration_seconds"),
        "planned_tss": float(row.planned_tss) if row.planned_tss is not None else None,
        "template_id": row.id,
        "date": scheduled_date.isoformat(),
    }
