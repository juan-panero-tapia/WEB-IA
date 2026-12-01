from typing import Any, Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class Response(BaseModel, Generic[T]):
    data: T
    meta: dict[str, Any] = {}
    error: str | None = None


class PaginatedMeta(BaseModel):
    total: int
    page: int
    per_page: int


def paginated(data: list, total: int, page: int, per_page: int) -> dict:
    return {
        "data": data,
        "meta": {"total": total, "page": page, "per_page": per_page},
        "error": None,
    }


def ok(data: Any) -> dict:
    return {"data": data, "meta": {}, "error": None}
