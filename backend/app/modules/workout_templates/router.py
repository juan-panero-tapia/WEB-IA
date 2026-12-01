from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.core.deps import CurrentUser, DB, require_roles
from app.modules.workout_templates import service
from app.modules.workout_templates.schemas import (
    PrescribeTemplateIn,
    WorkoutTemplateIn,
)
from app.shared.schemas import ok

router = APIRouter(prefix="/workout-templates", tags=["workout-templates"])


@router.get("")
async def list_workout_templates(
    payload: CurrentUser,
    db: DB,
    category: Annotated[str | None, Query()] = None,
    search: Annotated[str | None, Query()] = None,
):
    """Biblioteca: plantillas globales + las del usuario, filtrables."""
    user_id = int(payload["sub"])
    return ok(await service.list_templates(db, user_id, category, search))


@router.post("", status_code=201)
async def create_workout_template(
    body: WorkoutTemplateIn,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached"))],
    db: DB,
):
    """Crear una plantilla propia (admin y autoentrenados)."""
    return ok(await service.create_template(db, int(payload["sub"]), body))


@router.delete("/{template_id}", status_code=204)
async def delete_workout_template(
    template_id: int,
    payload: Annotated[dict, Depends(require_roles("admin", "self_coached"))],
    db: DB,
):
    """Borrar una plantilla propia (solo las tuyas; las globales no se borran)."""
    await service.delete_template(db, int(payload["sub"]), template_id)


@router.post("/{template_id}/prescribe")
async def prescribe_workout_template(
    template_id: int, body: PrescribeTemplateIn, payload: CurrentUser, db: DB
):
    """Crea el workout en Garmin, guarda su TSS y lo programa en `date`."""
    return ok(
        await service.prescribe_template(
            db, payload, template_id, body.date, body.athlete_id
        )
    )
