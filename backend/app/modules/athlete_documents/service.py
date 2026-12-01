import hashlib
import hmac
import re
import time
import unicodedata
from datetime import date
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.auth import decode_token
from app.modules.athlete_documents import repository
from app.modules.athlete_documents.models import AthleteDocument
from app.modules.athletes.models import CoachAthlete

MAX_BYTES = 60 * 1024 * 1024


def _root() -> Path:
    return Path(settings.ATHLETE_DOCS_DIR).resolve()


def _slug(text: str, fallback: str = "general") -> str:
    plain = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    value = re.sub(r"[^a-zA-Z0-9]+", "-", plain).strip("-").lower()
    return (value or fallback)[:120]


def _safe_filename(name: str) -> str:
    base = Path(name or "documento.pdf").name
    base = re.sub(r"[\\/\x00-\x1f]", "-", base).strip().strip(".")
    if not base.lower().endswith(".pdf"):
        base += ".pdf"
    return base[:300]


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _to_dict(doc: AthleteDocument) -> dict:
    return {
        "id": doc.id,
        "user_id": doc.user_id,
        "category": doc.category,
        "title": doc.title,
        "filename": doc.filename,
        "mime": doc.mime,
        "size_bytes": doc.size_bytes,
        "sha256": doc.sha256,
        "document_date": doc.document_date.isoformat() if doc.document_date else None,
        "sort_order": doc.sort_order,
        "created_at": doc.created_at,
        "updated_at": doc.updated_at,
    }


async def list_documents(
    db: AsyncSession, user_id: int, search: str | None = None, category: str | None = None
) -> dict:
    rows = await repository.list_documents(db, user_id, search=search, category=category)
    categories = await repository.list_categories(db, user_id)
    return {"items": [_to_dict(r) for r in rows], "categories": categories, "total": len(rows)}


async def get_document(db: AsyncSession, doc_id: int) -> AthleteDocument | None:
    return await repository.get_document(db, doc_id)


async def _is_assigned_coach(db: AsyncSession, coach_id: int, athlete_id: int) -> bool:
    assignment = await db.scalar(
        select(CoachAthlete.id).where(
            CoachAthlete.coach_id == coach_id,
            CoachAthlete.athlete_id == athlete_id,
        )
    )
    return assignment is not None


async def can_access(
    db: AsyncSession, doc: AthleteDocument, user_id: int, role: str | None
) -> bool:
    """El dueño, un administrador o el entrenador asignado al atleta."""
    if doc.user_id == user_id:
        return True
    if role == "admin":
        return True
    if role == "coach":
        return await _is_assigned_coach(db, user_id, doc.user_id)
    return False


def document_abs_path(doc: AthleteDocument) -> Path:
    root = _root()
    path = (root / doc.rel_path).resolve()
    if root != path and root not in path.parents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ruta de documento inválida")
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fichero no encontrado en el servidor")
    return path


def sign_document_link(doc_id: int, ttl_seconds: int = 900) -> str:
    exp = int(time.time()) + ttl_seconds
    sig = hmac.new(settings.SECRET_KEY.encode(), f"{doc_id}:{exp}".encode(), hashlib.sha256).hexdigest()
    return f"/api/v1/athlete-documents/{doc_id}/file?e={exp}&t={sig}"


def verify_document_signature(doc_id: int, exp: int, sig: str) -> bool:
    if not sig or exp < int(time.time()):
        return False
    expected = hmac.new(settings.SECRET_KEY.encode(), f"{doc_id}:{exp}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig)


async def upload_documents(
    db: AsyncSession,
    user_id: int,
    category: str,
    files: list[UploadFile],
    document_date: date | None = None,
) -> dict:
    category = (category or "").strip() or "General"
    if len(category) > 150:
        raise HTTPException(status_code=422, detail="La temática no puede superar 150 caracteres")
    if not files:
        raise HTTPException(status_code=422, detail="Selecciona al menos un PDF")

    root = _root()
    folder = root / str(user_id) / _slug(category)
    folder.mkdir(parents=True, exist_ok=True)

    created = updated = 0
    saved: list[dict] = []
    order = await repository.max_sort_order(db, user_id, category)
    for upload in files:
        filename = _safe_filename(upload.filename or "documento.pdf")
        data = await upload.read()
        if not data:
            continue
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail=f"{filename}: supera 60 MB")
        if not data.startswith(b"%PDF"):
            raise HTTPException(status_code=422, detail=f"{filename}: no parece un PDF válido")

        dest = folder / filename
        counter = 2
        while dest.exists():
            dest = folder / f"{Path(filename).stem}-{counter}.pdf"
            counter += 1
        dest.write_bytes(data)
        rel = dest.relative_to(root).as_posix()
        digest = _sha256(data)
        values = {
            "title": dest.stem.replace("_", " ").strip()[:300],
            "category": category,
            "filename": dest.name[:320],
            "mime": "application/pdf",
            "size_bytes": len(data),
            "sha256": digest,
            "document_date": document_date,
            "sort_order": order,
        }
        existing = await repository.get_by_rel_path(db, rel)
        if existing:
            for key, value in values.items():
                setattr(existing, key, value)
            updated += 1
            doc = existing
        else:
            doc = AthleteDocument(user_id=user_id, rel_path=rel, **values)
            db.add(doc)
            created += 1
        order += 1
        saved.append({"title": values["title"], "filename": values["filename"], "size_bytes": len(data)})
    await db.commit()
    return {
        "created": created,
        "updated": updated,
        "total": created + updated,
        "category": category,
        "files": saved,
    }


def user_from_bearer(request) -> tuple[int, str] | None:
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    payload = decode_token(token) if token else None
    if not payload or payload.get("type") != "access":
        return None
    return int(payload["sub"]), payload.get("role", "athlete")
