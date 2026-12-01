from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


# ── Categories ────────────────────────────────────────────────────────────────

class CategoryIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    slug: str = Field(..., min_length=1, max_length=120, pattern=r"^[a-z0-9-]+$")
    parent_id: int | None = None
    description: str | None = None
    order: int = 0


class CategoryOut(BaseModel):
    id: int
    name: str
    slug: str
    parent_id: int | None
    description: str | None
    order: int
    created_at: datetime


# ── Articles ──────────────────────────────────────────────────────────────────

class ArticleIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    slug: str = Field(..., min_length=1, max_length=320, pattern=r"^[a-z0-9-]+$")
    body: str = ""
    category_id: int | None = None
    tags: list[str] = []
    source_info: str | None = None


class ArticleUpdateIn(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=300)
    slug: str | None = Field(None, min_length=1, max_length=320, pattern=r"^[a-z0-9-]+$")
    body: str | None = None
    category_id: int | None = None
    tags: list[str] | None = None
    source_info: str | None = None


class ArticleOut(BaseModel):
    id: int
    title: str
    slug: str
    body: str
    category_id: int | None
    tags: list[str]
    status: Literal["draft", "published"]
    source_info: str | None
    author_id: int | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ArticleSummaryOut(BaseModel):
    id: int
    title: str
    slug: str
    category_id: int | None
    tags: list[str]
    status: Literal["draft", "published"]
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime


class WebLinkIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    url: str = Field(..., min_length=1, max_length=1200)
    category_id: int | None = None
    tags: list[str] = Field(default_factory=list)
    notes: str | None = None


class WebLinkIngestIn(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=300)
    url: str = Field(..., min_length=1, max_length=1200)
    category_id: int | None = None
    tags: list[str] = Field(default_factory=list)
    notes: str | None = None
    auto_publish: bool = False


class WebLinkUpdateIn(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=300)
    url: str | None = Field(None, min_length=1, max_length=1200)
    category_id: int | None = None
    tags: list[str] | None = None
    notes: str | None = None


class WebLinkOut(BaseModel):
    id: int
    title: str
    url: str
    category_id: int | None
    tags: list[str]
    notes: str | None
    status: Literal["draft", "published"]
    read_status: Literal["pending", "ready", "error"]
    fetched_title: str | None
    content_text: str | None
    content_preview: str | None
    read_error: str | None
    read_at: datetime | None
    author_id: int | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime


class WebLinkSummaryOut(BaseModel):
    id: int
    title: str
    url: str
    category_id: int | None
    tags: list[str]
    notes: str | None
    status: Literal["draft", "published"]
    read_status: Literal["pending", "ready", "error"]
    fetched_title: str | None
    content_preview: str | None
    read_error: str | None
    read_at: datetime | None
    author_id: int | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime


# ── Instagram posts ────────────────────────────────────────────────────────────

class InstagramSlideNoteIn(BaseModel):
    title: str = Field("", max_length=200)
    text: str = Field("", max_length=5000)


class InstagramSlideNoteOut(BaseModel):
    title: str
    text: str


class InstagramAssetOut(BaseModel):
    id: int
    asset_type: Literal["slide", "pdf"]
    position: int | None
    filename: str
    mime_type: str
    byte_size: int
    source_url: str | None


class InstagramPostIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    slug: str = Field(..., min_length=1, max_length=320, pattern=r"^[a-z0-9-]+$")
    caption: str | None = None
    category_id: int | None = None
    tags: list[str] = Field(default_factory=list)
    source_url: str = Field(..., min_length=1, max_length=1000)
    source_info: str | None = None
    dom_dump: str | None = None
    slide_urls: list[str] = Field(default_factory=list, max_length=20)
    slide_notes: list[InstagramSlideNoteIn] = Field(default_factory=list)


class InstagramPostImportIn(BaseModel):
    source_url: str = Field(..., min_length=1, max_length=1000)
    category_id: int | None = None
    tags: list[str] = Field(default_factory=list)
    source_info: str | None = None


class InstagramPostUpdateIn(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=300)
    slug: str | None = Field(None, min_length=1, max_length=320, pattern=r"^[a-z0-9-]+$")
    caption: str | None = None
    category_id: int | None = None
    tags: list[str] | None = None
    source_url: str | None = Field(None, min_length=1, max_length=1000)
    source_info: str | None = None
    dom_dump: str | None = None
    slide_urls: list[str] | None = Field(None, max_length=20)
    slide_notes: list[InstagramSlideNoteIn] | None = None


class InstagramPostSummaryOut(BaseModel):
    id: int
    title: str
    slug: str
    caption: str | None
    category_id: int | None
    tags: list[str]
    status: Literal["draft", "published"]
    source_url: str
    source_info: str | None
    slide_count: int
    cover_asset_id: int | None
    pdf_asset_id: int | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime


class InstagramPostOut(InstagramPostSummaryOut):
    slide_notes: list[InstagramSlideNoteOut]
    slides: list[InstagramAssetOut]
    pdf_asset: InstagramAssetOut | None
