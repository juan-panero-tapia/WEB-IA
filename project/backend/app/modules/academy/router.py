from typing import Annotated

from fastapi import APIRouter, File, Form, Query, UploadFile
from fastapi.responses import Response

from app.core.deps import AcademyIngestKey, AdminUser, CurrentUser, DB
from app.modules.academy import service
from app.modules.academy.schemas import (
    ArticleIn,
    ArticleUpdateIn,
    CategoryIn,
    InstagramPostImportIn,
    InstagramPostIn,
    InstagramPostUpdateIn,
    WebLinkIngestIn,
    WebLinkIn,
    WebLinkUpdateIn,
)
from app.shared.schemas import ok

router = APIRouter(prefix="/academy", tags=["academy"])


# ── Categories (public read, admin write) ─────────────────────────────────────

@router.get("/categories")
async def list_categories(db: DB, _: CurrentUser):
    return ok(await service.list_categories(db))


@router.post("/categories")
async def create_category(body: CategoryIn, db: DB, _: AdminUser):
    return ok(await service.create_category(db, body))


@router.put("/categories/{category_id}")
async def update_category(category_id: int, body: CategoryIn, db: DB, _: AdminUser):
    return ok(await service.update_category(db, category_id, body))


@router.delete("/categories/{category_id}", status_code=204)
async def delete_category(category_id: int, db: DB, _: AdminUser):
    await service.delete_category(db, category_id)


# ── Articles ──────────────────────────────────────────────────────────────────

@router.get("/articles")
async def list_articles(
    db: DB,
    payload: CurrentUser,
    status: Annotated[str | None, Query()] = None,
    category_id: Annotated[int | None, Query()] = None,
    search: Annotated[str | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
):
    role = payload.get("role", "athlete")
    if role != "admin":
        status = "published"
    rows, total = await service.list_articles(db, status, category_id, search, page, per_page)
    return {"data": rows, "meta": {"total": total, "page": page, "per_page": per_page}, "error": None}


@router.get("/articles/{article_id}")
async def get_article(article_id: int, db: DB, payload: CurrentUser):
    role = payload.get("role", "athlete")
    require_published = role != "admin"
    return ok(await service.get_article(db, article_id, require_published=require_published))


@router.post("/articles")
async def create_article(body: ArticleIn, db: DB, payload: AdminUser):
    return ok(await service.create_article(db, body, int(payload["sub"])))


@router.put("/articles/{article_id}")
async def update_article(article_id: int, body: ArticleUpdateIn, db: DB, _: AdminUser):
    return ok(await service.update_article(db, article_id, body))


@router.post("/articles/{article_id}/publish")
async def publish_article(article_id: int, db: DB, _: AdminUser):
    return ok(await service.publish_article(db, article_id))


@router.post("/articles/{article_id}/unpublish")
async def unpublish_article(article_id: int, db: DB, _: AdminUser):
    return ok(await service.unpublish_article(db, article_id))


@router.delete("/articles/{article_id}", status_code=204)
async def delete_article(article_id: int, db: DB, _: AdminUser):
    await service.delete_article(db, article_id)


@router.get("/web-links")
async def list_web_links(
    db: DB,
    payload: CurrentUser,
    status: Annotated[str | None, Query()] = None,
    category_id: Annotated[int | None, Query()] = None,
    search: Annotated[str | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
):
    role = payload.get("role", "athlete")
    if role != "admin":
        status = "published"
    rows, total = await service.list_web_links(db, status, category_id, search, page, per_page)
    return {"data": rows, "meta": {"total": total, "page": page, "per_page": per_page}, "error": None}


@router.get("/web-links/{web_link_id}")
async def get_web_link(web_link_id: int, db: DB, payload: CurrentUser):
    role = payload.get("role", "athlete")
    require_published = role != "admin"
    return ok(await service.get_web_link(db, web_link_id, require_published=require_published))


@router.post("/web-links")
async def create_web_link(body: WebLinkIn, db: DB, payload: AdminUser):
    return ok(await service.create_web_link(db, body, int(payload["sub"])))


@router.post("/web-links/ingest")
async def ingest_web_link(body: WebLinkIngestIn, db: DB, _: AcademyIngestKey):
    return ok(await service.ingest_web_link(db, body))


@router.put("/web-links/{web_link_id}")
async def update_web_link(web_link_id: int, body: WebLinkUpdateIn, db: DB, _: AdminUser):
    return ok(await service.update_web_link(db, web_link_id, body))


@router.post("/web-links/{web_link_id}/publish")
async def publish_web_link(web_link_id: int, db: DB, _: AdminUser):
    return ok(await service.publish_web_link(db, web_link_id))


@router.post("/web-links/{web_link_id}/unpublish")
async def unpublish_web_link(web_link_id: int, db: DB, _: AdminUser):
    return ok(await service.unpublish_web_link(db, web_link_id))


@router.post("/web-links/{web_link_id}/refresh")
async def refresh_web_link(web_link_id: int, db: DB, _: AdminUser):
    return ok(await service.refresh_web_link(db, web_link_id))


@router.delete("/web-links/{web_link_id}", status_code=204)
async def delete_web_link(web_link_id: int, db: DB, _: AdminUser):
    await service.delete_web_link(db, web_link_id)


# ── Instagram posts ────────────────────────────────────────────────────────────

@router.get("/instagram-posts")
async def list_instagram_posts(
    db: DB,
    payload: CurrentUser,
    status: Annotated[str | None, Query()] = None,
    category_id: Annotated[int | None, Query()] = None,
    search: Annotated[str | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
):
    role = payload.get("role", "athlete")
    if role != "admin":
        status = "published"
    rows, total = await service.list_instagram_posts(db, status, category_id, search, page, per_page)
    return {"data": rows, "meta": {"total": total, "page": page, "per_page": per_page}, "error": None}


@router.get("/instagram-posts/{post_id}")
async def get_instagram_post(post_id: int, db: DB, payload: CurrentUser):
    role = payload.get("role", "athlete")
    require_published = role != "admin"
    return ok(await service.get_instagram_post(db, post_id, require_published=require_published))


@router.post("/instagram-posts")
async def create_instagram_post(body: InstagramPostIn, db: DB, payload: AdminUser):
    return ok(await service.create_instagram_post(db, body, int(payload["sub"])))


@router.post("/instagram-posts/import")
async def import_instagram_post(body: InstagramPostImportIn, db: DB, payload: AdminUser):
    return ok(await service.import_instagram_post(db, body, int(payload["sub"])))


@router.post("/instagram-posts/upload-import")
async def upload_import_instagram_post(
    db: DB,
    payload: AdminUser,
    title: str = Form(...),
    caption: str = Form(default=""),
    source_url: str = Form(default=""),
    category_id: int | None = Form(default=None),
    tags: str = Form(default=""),
    source_info: str = Form(default="Importado manualmente"),
    slides: list[UploadFile] = File(...),
):
    tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []
    slide_files: list[tuple[str, bytes]] = []
    for slide in slides:
        data = await slide.read()
        slide_files.append((slide.filename or "image.jpg", data))

    return ok(
        await service.upload_import_instagram_post(
            db,
            title=title,
            caption=caption if caption else None,
            source_url=source_url if source_url else None,
            category_id=category_id,
            tags=tag_list,
            source_info=source_info if source_info else None,
            slide_files=slide_files,
            author_id=int(payload["sub"]),
        )
    )


@router.put("/instagram-posts/{post_id}")
async def update_instagram_post(post_id: int, body: InstagramPostUpdateIn, db: DB, _: AdminUser):
    return ok(await service.update_instagram_post(db, post_id, body))


@router.post("/instagram-posts/{post_id}/publish")
async def publish_instagram_post(post_id: int, db: DB, _: AdminUser):
    return ok(await service.publish_instagram_post(db, post_id))


@router.post("/instagram-posts/{post_id}/unpublish")
async def unpublish_instagram_post(post_id: int, db: DB, _: AdminUser):
    return ok(await service.unpublish_instagram_post(db, post_id))


@router.delete("/instagram-posts/{post_id}", status_code=204)
async def delete_instagram_post(post_id: int, db: DB, _: AdminUser):
    await service.delete_instagram_post(db, post_id)


@router.get("/instagram-assets/{asset_id}")
async def get_instagram_asset(asset_id: int, db: DB, payload: CurrentUser):
    role = payload.get("role", "athlete")
    data, mime_type, filename = await service.get_instagram_asset(
        db,
        asset_id,
        require_published=role != "admin",
    )
    return Response(
        content=data,
        media_type=mime_type,
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )
