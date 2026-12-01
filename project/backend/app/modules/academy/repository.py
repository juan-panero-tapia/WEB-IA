from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.academy.models import AcademyArticle, AcademyCategory, AcademyInstagramAsset, AcademyInstagramPost, AcademyWebLink


# ── Categories ────────────────────────────────────────────────────────────────

async def list_categories(db: AsyncSession) -> list[AcademyCategory]:
    rows = (await db.execute(
        select(AcademyCategory).order_by(AcademyCategory.order.asc(), AcademyCategory.name.asc())
    )).scalars().all()
    return list(rows)


async def get_category(db: AsyncSession, category_id: int) -> AcademyCategory | None:
    return (await db.execute(
        select(AcademyCategory).where(AcademyCategory.id == category_id)
    )).scalar_one_or_none()


async def get_category_by_slug(db: AsyncSession, slug: str) -> AcademyCategory | None:
    return (await db.execute(
        select(AcademyCategory).where(AcademyCategory.slug == slug)
    )).scalar_one_or_none()


async def create_category(
    db: AsyncSession, name: str, slug: str, parent_id: int | None,
    description: str | None, order: int,
) -> AcademyCategory:
    cat = AcademyCategory(name=name, slug=slug, parent_id=parent_id,
                          description=description, order=order)
    db.add(cat)
    await db.commit()
    await db.refresh(cat)
    return cat


async def update_category(
    db: AsyncSession, category_id: int, **fields
) -> AcademyCategory | None:
    cat = await get_category(db, category_id)
    if not cat:
        return None
    for k, v in fields.items():
        setattr(cat, k, v)
    await db.commit()
    await db.refresh(cat)
    return cat


async def delete_category(db: AsyncSession, category_id: int) -> bool:
    result = await db.execute(
        delete(AcademyCategory).where(AcademyCategory.id == category_id)
    )
    await db.commit()
    return result.rowcount > 0


# ── Articles ──────────────────────────────────────────────────────────────────

async def list_articles(
    db: AsyncSession,
    status: str | None = None,
    category_id: int | None = None,
    search: str | None = None,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[AcademyArticle], int]:
    q = select(AcademyArticle)
    if status:
        q = q.where(AcademyArticle.status == status)
    if category_id is not None:
        q = q.where(AcademyArticle.category_id == category_id)
    if search:
        like = f"%{search}%"
        q = q.where(or_(
            AcademyArticle.title.ilike(like),
            AcademyArticle.body.ilike(like),
        ))
    count_q = select(func.count()).select_from(q.subquery())
    total = (await db.execute(count_q)).scalar_one()
    rows = (await db.execute(
        q.order_by(AcademyArticle.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )).scalars().all()
    return list(rows), total


async def get_article(db: AsyncSession, article_id: int) -> AcademyArticle | None:
    return (await db.execute(
        select(AcademyArticle).where(AcademyArticle.id == article_id)
    )).scalar_one_or_none()


async def get_article_by_slug(db: AsyncSession, slug: str) -> AcademyArticle | None:
    return (await db.execute(
        select(AcademyArticle).where(AcademyArticle.slug == slug)
    )).scalar_one_or_none()


async def create_article(
    db: AsyncSession, title: str, slug: str, body: str,
    category_id: int | None, tags: list, source_info: str | None, author_id: int,
) -> AcademyArticle:
    art = AcademyArticle(
        title=title, slug=slug, body=body, category_id=category_id,
        tags=tags, source_info=source_info, author_id=author_id, status="draft",
    )
    db.add(art)
    await db.commit()
    await db.refresh(art)
    return art


async def update_article(
    db: AsyncSession, article_id: int, **fields
) -> AcademyArticle | None:
    art = await get_article(db, article_id)
    if not art:
        return None
    for k, v in fields.items():
        if v is not None:
            setattr(art, k, v)
    await db.commit()
    await db.refresh(art)
    return art


async def set_article_status(
    db: AsyncSession, article_id: int, status: str, published_at=None
) -> AcademyArticle | None:
    art = await get_article(db, article_id)
    if not art:
        return None
    art.status = status
    if published_at is not None:
        art.published_at = published_at
    await db.commit()
    await db.refresh(art)
    return art


async def delete_article(db: AsyncSession, article_id: int) -> bool:
    result = await db.execute(
        delete(AcademyArticle).where(AcademyArticle.id == article_id)
    )
    await db.commit()
    return result.rowcount > 0


async def list_web_links(
    db: AsyncSession,
    status: str | None = None,
    category_id: int | None = None,
    search: str | None = None,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[AcademyWebLink], int]:
    q = select(AcademyWebLink)
    if status:
        q = q.where(AcademyWebLink.status == status)
    if category_id is not None:
        q = q.where(AcademyWebLink.category_id == category_id)
    if search:
        like = f"%{search}%"
        q = q.where(or_(
            AcademyWebLink.title.ilike(like),
            AcademyWebLink.url.ilike(like),
            AcademyWebLink.notes.ilike(like),
            AcademyWebLink.fetched_title.ilike(like),
            AcademyWebLink.content_text.ilike(like),
        ))
    count_q = select(func.count()).select_from(q.subquery())
    total = (await db.execute(count_q)).scalar_one()
    rows = (await db.execute(
        q.order_by(AcademyWebLink.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )).scalars().all()
    return list(rows), total


async def get_web_link(db: AsyncSession, web_link_id: int) -> AcademyWebLink | None:
    return (await db.execute(
        select(AcademyWebLink).where(AcademyWebLink.id == web_link_id)
    )).scalar_one_or_none()


async def create_web_link(
    db: AsyncSession,
    title: str,
    url: str,
    category_id: int | None,
    tags: list,
    notes: str | None,
    author_id: int | None,
) -> AcademyWebLink:
    link = AcademyWebLink(
        title=title,
        url=url,
        category_id=category_id,
        tags=tags,
        notes=notes,
        author_id=author_id,
        status="draft",
    )
    db.add(link)
    await db.commit()
    await db.refresh(link)
    return link


async def update_web_link(
    db: AsyncSession, web_link_id: int, **fields
) -> AcademyWebLink | None:
    link = await get_web_link(db, web_link_id)
    if not link:
        return None
    for k, v in fields.items():
        setattr(link, k, v)
    await db.commit()
    await db.refresh(link)
    return link


async def set_web_link_status(
    db: AsyncSession, web_link_id: int, status: str, published_at=None
) -> AcademyWebLink | None:
    link = await get_web_link(db, web_link_id)
    if not link:
        return None
    link.status = status
    link.published_at = published_at
    await db.commit()
    await db.refresh(link)
    return link


async def delete_web_link(db: AsyncSession, web_link_id: int) -> bool:
    result = await db.execute(
        delete(AcademyWebLink).where(AcademyWebLink.id == web_link_id)
    )
    await db.commit()
    return result.rowcount > 0


# ── Instagram posts ────────────────────────────────────────────────────────────

async def list_instagram_posts(
    db: AsyncSession,
    status: str | None = None,
    category_id: int | None = None,
    search: str | None = None,
    page: int = 1,
    per_page: int = 20,
) -> tuple[list[AcademyInstagramPost], int]:
    q = select(AcademyInstagramPost)
    if status:
        q = q.where(AcademyInstagramPost.status == status)
    if category_id is not None:
        q = q.where(AcademyInstagramPost.category_id == category_id)
    if search:
        like = f"%{search}%"
        q = q.where(or_(
            AcademyInstagramPost.title.ilike(like),
            AcademyInstagramPost.caption.ilike(like),
        ))
    count_q = select(func.count()).select_from(q.subquery())
    total = (await db.execute(count_q)).scalar_one()
    rows = (await db.execute(
        q.order_by(AcademyInstagramPost.created_at.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )).scalars().all()
    return list(rows), total


async def get_instagram_post(db: AsyncSession, post_id: int) -> AcademyInstagramPost | None:
    return (await db.execute(
        select(AcademyInstagramPost).where(AcademyInstagramPost.id == post_id)
    )).scalar_one_or_none()


async def get_instagram_post_by_slug(db: AsyncSession, slug: str) -> AcademyInstagramPost | None:
    return (await db.execute(
        select(AcademyInstagramPost).where(AcademyInstagramPost.slug == slug)
    )).scalar_one_or_none()


async def get_instagram_post_by_source_url(db: AsyncSession, source_url: str) -> AcademyInstagramPost | None:
    return (await db.execute(
        select(AcademyInstagramPost).where(AcademyInstagramPost.source_url == source_url)
    )).scalar_one_or_none()


async def create_instagram_post(
    db: AsyncSession,
    *,
    title: str,
    slug: str,
    caption: str | None,
    category_id: int | None,
    tags: list,
    source_url: str,
    source_info: str | None,
    slide_notes: list,
    slide_count: int,
    pdf_filename: str | None,
    author_id: int,
) -> AcademyInstagramPost:
    post = AcademyInstagramPost(
        title=title,
        slug=slug,
        caption=caption,
        category_id=category_id,
        tags=tags,
        source_url=source_url,
        source_info=source_info,
        slide_notes=slide_notes,
        slide_count=slide_count,
        pdf_filename=pdf_filename,
        author_id=author_id,
        status="draft",
    )
    db.add(post)
    await db.flush()
    return post


async def update_instagram_post(
    db: AsyncSession, post_id: int, **fields
) -> AcademyInstagramPost | None:
    post = await get_instagram_post(db, post_id)
    if not post:
        return None
    for k, v in fields.items():
        setattr(post, k, v)
    await db.flush()
    return post


async def replace_instagram_assets(
    db: AsyncSession,
    post_id: int,
    assets: list[dict],
) -> None:
    await db.execute(delete(AcademyInstagramAsset).where(AcademyInstagramAsset.post_id == post_id))
    if assets:
        db.add_all([AcademyInstagramAsset(post_id=post_id, **asset) for asset in assets])
    await db.flush()


async def list_instagram_assets(db: AsyncSession, post_id: int) -> list[AcademyInstagramAsset]:
    rows = (await db.execute(
        select(AcademyInstagramAsset)
        .where(AcademyInstagramAsset.post_id == post_id)
        .order_by(
            AcademyInstagramAsset.asset_type.asc(),
            AcademyInstagramAsset.position.is_(None),
            AcademyInstagramAsset.position.asc(),
            AcademyInstagramAsset.id.asc(),
        )
    )).scalars().all()
    return list(rows)


async def get_instagram_asset(db: AsyncSession, asset_id: int) -> AcademyInstagramAsset | None:
    return (await db.execute(
        select(AcademyInstagramAsset).where(AcademyInstagramAsset.id == asset_id)
    )).scalar_one_or_none()


async def set_instagram_post_status(
    db: AsyncSession, post_id: int, status: str, published_at=None
) -> AcademyInstagramPost | None:
    post = await get_instagram_post(db, post_id)
    if not post:
        return None
    post.status = status
    post.published_at = published_at
    await db.commit()
    await db.refresh(post)
    return post


async def delete_instagram_post(db: AsyncSession, post_id: int) -> bool:
    result = await db.execute(
        delete(AcademyInstagramPost).where(AcademyInstagramPost.id == post_id)
    )
    await db.commit()
    return result.rowcount > 0
