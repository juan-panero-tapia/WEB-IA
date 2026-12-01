"""Publicación en Instagram usando las credenciales del usuario propietario.

instagrapi es síncrono: las descargas y las subidas se ejecutan en un hilo para
no bloquear el event loop. Nunca se publica nada en tests ni en import.
"""

from __future__ import annotations

import asyncio
import logging
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import requests
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.integrations.service import get_instagram_client_for_user
from app.modules.social.models import SocialPost
from app.modules.social.schemas import SocialPostIn, SocialPostUpdate

logger = logging.getLogger(__name__)

UTC = timezone.utc
_DOWNLOAD_TIMEOUT = 90
_ERROR_MAX = 2000
_MAX_BATCH = 20

_EXT_BY_TYPE = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/heic": ".heic",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/webm": ".webm",
}
_DEFAULT_EXT = {"image": ".jpg", "video": ".mp4"}


def _as_utc(value: datetime | None) -> datetime | None:
    """Normaliza a UTC; sin zona se asume UTC (el frontend envía ISO con Z)."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def post_to_dict(post: SocialPost) -> dict:
    return {
        "id": post.id,
        "owner_user_id": post.owner_user_id,
        "network": post.network,
        "caption": post.caption,
        "media": list(post.media or []),
        "media_type": post.media_type,
        "scheduled_for": post.scheduled_for,
        "status": post.status,
        "published_at": post.published_at,
        "external_id": post.external_id,
        "error": post.error,
        "created_at": post.created_at,
        "updated_at": post.updated_at,
    }


def _normalize_media_type(media: list[str], media_type: str) -> str:
    """Varias URLs siempre son carrusel; un carrusel de una sola pieza es imagen."""
    if len(media) > 1:
        return "carousel"
    if media_type == "carousel":
        return "image"
    return media_type


def _describe(exc: Exception) -> str:
    text = str(exc).strip() or exc.__class__.__name__
    return " ".join(text.split())[:_ERROR_MAX]


# ── Descarga y subida (bloqueante, se llama en un hilo) ───────────────────────


def _download(url: str, dest: Path, index: int) -> Path:
    try:
        with requests.get(
            url,
            timeout=_DOWNLOAD_TIMEOUT,
            stream=True,
            headers={"User-Agent": "Mozilla/5.0 (compatible; PerformancePlatform/1.0)"},
        ) as resp:
            resp.raise_for_status()
            content_type = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            ext = _EXT_BY_TYPE.get(content_type)
            if not ext:
                guessed = Path(url.split("?")[0]).suffix.lower()
                ext = guessed if guessed in _EXT_BY_TYPE.values() else ""
            if not ext:
                ext = ".mp4" if content_type.startswith("video/") else ".jpg"
            path = dest / f"media-{index}{ext}"
            with path.open("wb") as fh:
                for chunk in resp.iter_content(chunk_size=65536):
                    if chunk:
                        fh.write(chunk)
    except requests.RequestException as exc:
        raise ValueError(f"No se pudo descargar el archivo {index + 1}: {exc}") from exc

    if path.stat().st_size == 0:
        raise ValueError(f"El archivo {index + 1} está vacío")
    return path


def _upload(client, media_type: str, paths: list[Path], caption: str) -> str:
    if media_type == "video":
        uploader = getattr(client, "clip_upload", None) or client.video_upload
        result = uploader(paths[0], caption)
    elif media_type == "carousel":
        result = client.album_upload(paths, caption)
    else:
        result = client.photo_upload(paths[0], caption)

    media_pk = getattr(result, "pk", None) or getattr(result, "id", None)
    return str(media_pk or result)


def _publish_blocking(client, media_type: str, media: list[str], caption: str) -> str:
    with tempfile.TemporaryDirectory(prefix="social-post-") as tmp:
        paths = [_download(url, Path(tmp), index) for index, url in enumerate(media)]
        return _upload(client, media_type, paths, caption)


# ── Casos de uso ──────────────────────────────────────────────────────────────


async def list_posts(
    db: AsyncSession, status_filter: str | None = None, limit: int = 100
) -> list[SocialPost]:
    stmt = select(SocialPost)
    if status_filter:
        stmt = stmt.where(SocialPost.status == status_filter)
    stmt = stmt.order_by(
        SocialPost.scheduled_for.desc().nullslast(), SocialPost.created_at.desc()
    ).limit(limit)
    return list((await db.scalars(stmt)).all())


async def create_post(db: AsyncSession, owner_user_id: int, body: SocialPostIn) -> SocialPost:
    media = [url.strip() for url in body.media]
    media_type = _normalize_media_type(media, body.media_type)
    scheduled_for = _as_utc(body.scheduled_for)

    post = SocialPost(
        owner_user_id=owner_user_id,
        network="instagram",
        caption=body.caption or "",
        media=media,
        media_type=media_type,
        scheduled_for=scheduled_for,
        status="scheduled" if scheduled_for else "draft",
    )
    db.add(post)
    await db.commit()
    await db.refresh(post)
    return post


async def update_post(db: AsyncSession, post_id: int, body: SocialPostUpdate) -> SocialPost:
    post = await db.get(SocialPost, post_id)
    if post is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Publicación no encontrada")
    if post.status == "published":
        raise HTTPException(status.HTTP_409_CONFLICT, "Una publicación publicada no se puede editar")

    data = body.model_dump(exclude_unset=True)
    if "caption" in data and data["caption"] is not None:
        post.caption = data["caption"]
    if "media" in data and data["media"] is not None:
        post.media = list(data["media"])
    if "media_type" in data and data["media_type"] is not None:
        post.media_type = data["media_type"]
    if "scheduled_for" in data:
        post.scheduled_for = _as_utc(data["scheduled_for"])
        post.status = "scheduled" if post.scheduled_for else "draft"

    post.media_type = _normalize_media_type(list(post.media or []), post.media_type)
    if post.status == "failed":
        post.status = "scheduled" if post.scheduled_for else "draft"
        post.error = None

    await db.commit()
    await db.refresh(post)
    return post


async def delete_post(db: AsyncSession, post_id: int) -> None:
    post = await db.get(SocialPost, post_id)
    if post is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Publicación no encontrada")
    if post.status == "published":
        raise HTTPException(status.HTTP_409_CONFLICT, "Una publicación publicada no se puede borrar")
    await db.delete(post)
    await db.commit()


async def publish_post(db: AsyncSession, post_id: int) -> SocialPost:
    """Publica una pieza ya existente. Guarda el resultado y propaga el error."""
    post = await db.get(SocialPost, post_id)
    if post is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Publicación no encontrada")

    media = [str(url).strip() for url in (post.media or []) if str(url).strip()]
    if not media:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La publicación no tiene imágenes ni vídeo")

    client = await get_instagram_client_for_user(db, post.owner_user_id)
    if client is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Conecta Instagram en Integraciones para poder publicar",
        )

    try:
        loop = asyncio.get_running_loop()
        external_id = await loop.run_in_executor(
            None,
            lambda: _publish_blocking(client, post.media_type, media, post.caption or ""),
        )
    except Exception as exc:  # noqa: BLE001 - cualquier fallo de instagrapi/red
        detail = _describe(exc)
        post.status = "failed"
        post.error = detail
        post.updated_at = datetime.now(UTC)
        await db.commit()
        logger.warning("social: fallo al publicar el post %s: %s", post.id, detail)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, f"Instagram rechazó la publicación: {detail}"
        ) from exc

    post.status = "published"
    post.published_at = datetime.now(UTC)
    post.external_id = str(external_id)[:100]
    post.error = None
    post.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(post)
    logger.info("social: post %s publicado como %s", post.id, post.external_id)
    return post


async def publish_due_posts(db: AsyncSession) -> dict:
    """Publica las programadas vencidas. Una que falla no aborta el lote."""
    now = datetime.now(UTC)
    stmt = (
        select(SocialPost)
        .where(
            SocialPost.status == "scheduled",
            SocialPost.scheduled_for.is_not(None),
            SocialPost.scheduled_for <= now,
        )
        .order_by(SocialPost.scheduled_for.asc())
        .limit(_MAX_BATCH)
    )
    due = list((await db.scalars(stmt)).all())

    published: list[int] = []
    failed: list[dict] = []
    for post in due:
        try:
            await publish_post(db, post.id)
            published.append(post.id)
        except HTTPException as exc:
            # Sin credenciales se deja en 'scheduled' para reintentar más tarde.
            if exc.status_code == status.HTTP_400_BAD_REQUEST:
                logger.warning("social: post %s aplazado: %s", post.id, exc.detail)
                failed.append({"id": post.id, "error": str(exc.detail)})
                continue
            failed.append({"id": post.id, "error": str(exc.detail)})
        except Exception as exc:  # noqa: BLE001 - el lote continúa
            logger.exception("social: error inesperado con el post %s", post.id)
            failed.append({"id": post.id, "error": _describe(exc)})

    return {"checked": len(due), "published": published, "failed": failed}
