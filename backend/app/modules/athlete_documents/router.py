from datetime import date
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse

from app.core.deps import AdminUser, CurrentUser, DB, can_read_athlete
from app.modules.athlete_documents import service
from app.shared.schemas import ok

router = APIRouter(prefix="/athlete-documents", tags=["athlete-documents"])

# Static paths before /{doc_id}.
@router.get("")
async def list_my_documents(
    db: DB,
    payload: CurrentUser,
    search: Annotated[str | None, Query()] = None,
    category: Annotated[str | None, Query()] = None,
):
    return ok(await service.list_documents(db, int(payload["sub"]), search=search, category=category))


@router.post("/upload", status_code=201)
async def upload_my_documents(
    db: DB,
    payload: CurrentUser,
    category: Annotated[str, Form()] = "General",
    document_date: Annotated[str | None, Form()] = None,
    files: list[UploadFile] = File(...),
):
    parsed_date = None
    if document_date:
        try:
            parsed_date = date.fromisoformat(document_date)
        except ValueError:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Fecha inválida (YYYY-MM-DD)")
    return ok(await service.upload_documents(db, int(payload["sub"]), category, files, parsed_date))


@router.get("/user/{user_id}")
async def list_user_documents(
    user_id: int,
    db: DB,
    payload: CurrentUser,
    search: Annotated[str | None, Query()] = None,
    category: Annotated[str | None, Query()] = None,
):
    """Documentos de un atleta: solo él mismo, un admin o su entrenador asignado."""
    if not await can_read_athlete(payload, user_id, db):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sin acceso a los documentos de este atleta")
    return ok(await service.list_documents(db, user_id, search=search, category=category))


@router.post("/user/{user_id}/upload", status_code=201)
async def admin_upload_documents(
    user_id: int,
    db: DB,
    _: AdminUser,
    category: Annotated[str, Form()] = "General",
    document_date: Annotated[str | None, Form()] = None,
    files: list[UploadFile] = File(...),
):
    parsed_date = None
    if document_date:
        try:
            parsed_date = date.fromisoformat(document_date)
        except ValueError:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Fecha inválida (YYYY-MM-DD)")
    return ok(await service.upload_documents(db, user_id, category, files, parsed_date))


@router.get("/{doc_id}/link")
async def get_document_link(doc_id: int, db: DB, payload: CurrentUser):
    doc = await service.get_document(db, doc_id)
    if not doc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Documento no encontrado")
    if not await service.can_access(db, doc, int(payload["sub"]), payload.get("role")):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sin acceso a este documento")
    return ok({"url": service.sign_document_link(doc_id), "expires_in": 900})


@router.get("/{doc_id}/file")
async def get_document_file(
    doc_id: int,
    request: Request,
    db: DB,
    t: Annotated[str | None, Query()] = None,
    e: Annotated[int | None, Query()] = None,
):
    signed = bool(t and e and service.verify_document_signature(doc_id, e, t))
    identity = service.user_from_bearer(request)
    if not signed:
        if not identity:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    doc = await service.get_document(db, doc_id)
    if not doc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Documento no encontrado")
    if not signed and identity and not await service.can_access(db, doc, identity[0], identity[1]):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sin acceso a este documento")
    path = service.document_abs_path(doc)
    return FileResponse(
        path=str(path),
        media_type=doc.mime or "application/pdf",
        filename=doc.filename,
        content_disposition_type="inline",
    )


@router.delete("/{doc_id}", status_code=204)
async def delete_document(doc_id: int, db: DB, payload: CurrentUser):
    doc = await service.get_document(db, doc_id)
    if not doc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Documento no encontrado")
    if not await service.can_access(db, doc, int(payload["sub"]), payload.get("role")):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sin acceso a este documento")
    path = service.document_abs_path(doc)
    await db.delete(doc)
    await db.commit()
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass
