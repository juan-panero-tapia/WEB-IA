from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import AdminUser, DB
from app.modules.social import service
from app.modules.social.schemas import SocialPostIn, SocialPostUpdate
from app.shared.schemas import ok

router = APIRouter(prefix="/social", tags=["social"])


@router.get("/posts")
async def list_posts(
    db: DB,
    _: AdminUser,
    status: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
):
    posts = await service.list_posts(db, status, limit)
    return ok([service.post_to_dict(post) for post in posts])


@router.post("/posts", status_code=201)
async def create_post(body: SocialPostIn, db: DB, payload: AdminUser):
    post = await service.create_post(db, int(payload["sub"]), body)
    if body.publish_now:
        post = await service.publish_post(db, post.id)
    return ok(service.post_to_dict(post))


@router.patch("/posts/{post_id}")
async def update_post(post_id: int, body: SocialPostUpdate, db: DB, _: AdminUser):
    post = await service.update_post(db, post_id, body)
    return ok(service.post_to_dict(post))


@router.delete("/posts/{post_id}", status_code=204)
async def delete_post(post_id: int, db: DB, _: AdminUser):
    await service.delete_post(db, post_id)


@router.post("/posts/{post_id}/publish")
async def publish_post(post_id: int, db: DB, _: AdminUser):
    post = await service.publish_post(db, post_id)
    return ok(service.post_to_dict(post))
