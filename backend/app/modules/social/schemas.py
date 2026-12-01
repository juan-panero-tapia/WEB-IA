from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

MediaType = Literal["image", "video", "carousel"]

MAX_MEDIA = 10


def _clean_media(values: list[str]) -> list[str]:
    cleaned = [str(v).strip() for v in values if str(v).strip()]
    if not cleaned:
        raise ValueError("Añade al menos una URL de imagen o vídeo")
    if len(cleaned) > MAX_MEDIA:
        raise ValueError(f"Máximo {MAX_MEDIA} imágenes o vídeos por publicación")
    for url in cleaned:
        if not url.startswith(("http://", "https://")):
            raise ValueError("Las URLs deben empezar por http:// o https://")
    return cleaned


class SocialPostIn(BaseModel):
    caption: str = ""
    media: list[str] = Field(default_factory=list, max_length=MAX_MEDIA)
    media_type: MediaType = "image"
    scheduled_for: datetime | None = None
    publish_now: bool = False

    @field_validator("media")
    @classmethod
    def validate_media(cls, value: list[str]) -> list[str]:
        return _clean_media(value)


class SocialPostUpdate(BaseModel):
    caption: str | None = None
    media: list[str] | None = Field(default=None, max_length=MAX_MEDIA)
    media_type: MediaType | None = None
    scheduled_for: datetime | None = None

    @field_validator("media")
    @classmethod
    def validate_media(cls, value: list[str] | None) -> list[str] | None:
        return _clean_media(value) if value is not None else None
