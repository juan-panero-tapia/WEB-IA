import asyncio
import hashlib
import hmac
import logging
import os
import shutil
import time
import re
import subprocess
import tempfile
import unicodedata
from pathlib import Path
from datetime import datetime, timezone
from html import unescape
from html.parser import HTMLParser
from io import BytesIO
from urllib.parse import urlparse

from fastapi import HTTPException, status
import requests
from fpdf import FPDF
from PIL import Image

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings

from app.modules.academy import repository
from app.modules.academy.schemas import (
    ArticleIn,
    ArticleUpdateIn,
    CategoryIn,
    InstagramPostImportIn,
    InstagramPostIn,
    InstagramPostUpdateIn,
)
from app.modules.integrations import instagram as _instagram_client
from app.modules.integrations import service as _integration_svc

logger = logging.getLogger(__name__)


def _cat_dict(cat) -> dict:
    return {
        "id": cat.id,
        "name": cat.name,
        "slug": cat.slug,
        "parent_id": cat.parent_id,
        "description": cat.description,
        "order": cat.order,
        "created_at": cat.created_at,
    }


def _article_dict(art) -> dict:
    return {
        "id": art.id,
        "title": art.title,
        "slug": art.slug,
        "body": art.body,
        "category_id": art.category_id,
        "tags": art.tags or [],
        "status": art.status,
        "source_info": art.source_info,
        "author_id": art.author_id,
        "published_at": art.published_at,
        "created_at": art.created_at,
        "updated_at": art.updated_at,
    }


def _article_summary(art) -> dict:
    d = _article_dict(art)
    d.pop("body")
    return d


_INSTAGRAM_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Referer": "https://www.instagram.com/",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
}
_EDGE_CANDIDATE_PATHS = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]
_EDGE_RENDER_TIMEOUT_MS = 15000
_EDGE_RENDER_TIMEOUT_S = 45
_SLIDE_ALT_PREFIXES = (
    "Puede ser una imagen de texto que dice",
    "Puede ser una imagen de",
    "May be an image of text that says",
    "May be an image of",
    "No photo description available",
    "No hay descripcion de la foto disponible",
)


class _InstagramImageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.images: list[dict[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "img":
            return
        payload: dict[str, str] = {}
        for key, value in attrs:
            if key and value is not None:
                payload[key.lower()] = value
        if payload:
            self.images.append(payload)


def _safe_text(value: str | None) -> str:
    if not value:
        return ""
    normalized = unicodedata.normalize("NFKD", value)
    return normalized.encode("ascii", "ignore").decode("ascii")


def _decode_dom_text(text: str) -> str:
    text = re.sub(r"\\+/", "/", text)
    text = text.replace("\\u0026", "&")
    text = text.replace("\\u0025", "%")
    text = text.replace("\\/", "/")
    text = text.replace("&amp;", "&")
    return text


def _extract_image_urls(dom_text: str) -> list[str]:
    raw = dom_text or ""
    text = _decode_dom_text(raw)
    display_urls = re.findall(r'\\"display_url\\":\\"(.*?)\\"', raw)
    resource_urls = re.findall(r'\\"src\\":\\"(.*?)\\"', raw)
    candidates: list[str] = []
    for url in display_urls + resource_urls:
        url = _decode_dom_text(url)
        lower = url.lower()
        if "cdninstagram.com" not in lower:
            continue
        if not any(ext in lower for ext in (".jpg", ".jpeg", ".png", ".webp")):
            continue
        if "_nc_ht=scontent" not in lower:
            continue
        if url not in candidates:
            candidates.append(url)

    def quality_key(url: str) -> int:
        match = re.search(r"p(\d+)x(\d+)", url)
        if match:
            return int(match.group(1)) * int(match.group(2))
        match = re.search(r"s(\d+)x(\d+)", url)
        if match:
            return int(match.group(1)) * int(match.group(2))
        match = re.search(r"c\d+\.\d+\.(\d+)\.(\d+)", url)
        if match:
            return int(match.group(1)) * int(match.group(2))
        return 0

    by_id: dict[str, dict] = {}
    for url in candidates:
        match = re.search(r"/(\d+_\d+_\d+_n\.(?:jpg|jpeg|png|webp))", url, re.IGNORECASE)
        key = match.group(1) if match else url
        best = by_id.get(key)
        if best is None or quality_key(url) > quality_key(best["url"]):
            by_id[key] = {"url": url, "pos": text.find(url)}

    result = list(by_id.values())
    result.sort(key=lambda item: item["pos"] if item["pos"] >= 0 else 10**12)
    preferred = [item["url"] for item in result if "p1080x1080" in item["url"].lower()]
    if preferred:
        return preferred
    return [item["url"] for item in result]


def _normalize_slide_notes(
    title: str,
    caption: str | None,
    slide_count: int,
    slide_notes: list[dict] | None,
) -> list[dict[str, str]]:
    raw_notes = slide_notes or []
    notes: list[dict[str, str]] = []
    fallback_text = (caption or "Publicacion de Instagram").strip() or "Publicacion de Instagram"

    for index in range(slide_count):
        raw = raw_notes[index] if index < len(raw_notes) else {}
        note_title = str(raw.get("title") or "").strip() or (title if index == 0 else f"Diapositiva {index + 1}")
        note_text = str(raw.get("text") or "").strip() or fallback_text
        notes.append({"title": note_title, "text": note_text})

    return notes


def _download_image_as_jpeg(url: str) -> bytes:
    response = requests.get(url, headers=_INSTAGRAM_HEADERS, timeout=60)
    response.raise_for_status()
    image = Image.open(BytesIO(response.content)).convert("RGB")
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=95)
    return buffer.getvalue()


def _build_pdf_asset(slug: str, slide_assets: list[dict], slide_notes: list[dict[str, str]]) -> dict:
    pdf = FPDF(unit="pt")
    pdf.set_auto_page_break(False)
    temp_paths: list[str] = []

    try:
        for asset, note in zip(slide_assets, slide_notes):
            image_bytes = asset["data"]
            with Image.open(BytesIO(image_bytes)) as image:
                width_px, height_px = image.size

            with tempfile.NamedTemporaryFile(delete=False, suffix=".jpg") as tmp:
                tmp.write(image_bytes)
                temp_paths.append(tmp.name)
                image_path = tmp.name

            page_width = width_px + 96
            page_height = height_px + 180
            pdf.add_page(format=(page_width, page_height))
            pdf.image(image_path, x=48, y=36, w=width_px, h=height_px)

            pdf.set_xy(48, height_px + 56)
            pdf.set_font("Helvetica", "B", 16)
            pdf.multi_cell(page_width - 96, 20, _safe_text(note["title"]))
            pdf.set_font("Helvetica", "", 12)
            pdf.set_x(48)
            pdf.multi_cell(page_width - 96, 16, _safe_text(note["text"]))

        pdf_bytes = bytes(pdf.output())
    finally:
        for temp_path in temp_paths:
            try:
                os.unlink(temp_path)
            except OSError:
                pass

    return {
        "asset_type": "pdf",
        "position": None,
        "filename": f"{slug}.pdf",
        "mime_type": "application/pdf",
        "source_url": None,
        "data": pdf_bytes,
        "byte_size": len(pdf_bytes),
    }


def _build_instagram_assets(
    slug: str,
    title: str,
    caption: str | None,
    slide_urls: list[str],
    slide_notes: list[dict] | None,
) -> dict:
    unique_urls: list[str] = []
    for url in slide_urls:
        clean = url.strip()
        if clean and clean not in unique_urls:
            unique_urls.append(clean)

    if not unique_urls:
        raise ValueError("No slide URLs available")

    slide_assets: list[dict] = []
    for index, url in enumerate(unique_urls, start=1):
        image_bytes = _download_image_as_jpeg(url)
        slide_assets.append(
            {
                "asset_type": "slide",
                "position": index,
                "filename": f"{slug}-slide-{index:02d}.jpg",
                "mime_type": "image/jpeg",
                "source_url": url,
                "data": image_bytes,
                "byte_size": len(image_bytes),
            }
        )

    normalized_notes = _normalize_slide_notes(title, caption, len(slide_assets), slide_notes)
    pdf_asset = _build_pdf_asset(slug, slide_assets, normalized_notes)
    return {
        "slide_assets": slide_assets,
        "pdf_asset": pdf_asset,
        "slide_notes": normalized_notes,
        "slide_count": len(slide_assets),
        "pdf_filename": pdf_asset["filename"],
    }


def _convert_upload_to_jpeg(raw_bytes: bytes) -> bytes:
    """Convert uploaded image bytes to JPEG format."""
    image = Image.open(BytesIO(raw_bytes)).convert("RGB")
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=95)
    return buffer.getvalue()


def _build_instagram_assets_from_uploads(
    slug: str,
    title: str,
    caption: str | None,
    slide_files: list[tuple[str, bytes]],
) -> dict:
    if not slide_files:
        raise ValueError("No slide images provided")

    slide_assets: list[dict] = []
    for index, (_original_name, raw_data) in enumerate(slide_files, start=1):
        image_bytes = _convert_upload_to_jpeg(raw_data)
        slide_assets.append(
            {
                "asset_type": "slide",
                "position": index,
                "filename": f"{slug}-slide-{index:02d}.jpg",
                "mime_type": "image/jpeg",
                "source_url": None,
                "data": image_bytes,
                "byte_size": len(image_bytes),
            }
        )

    normalized_notes = _normalize_slide_notes(title, caption, len(slide_assets), None)
    pdf_asset = _build_pdf_asset(slug, slide_assets, normalized_notes)
    return {
        "slide_assets": slide_assets,
        "pdf_asset": pdf_asset,
        "slide_notes": normalized_notes,
        "slide_count": len(slide_assets),
        "pdf_filename": pdf_asset["filename"],
    }


async def _run_blocking(fn, *args):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, lambda: fn(*args))


def _instagram_asset_dict(asset) -> dict:
    return {
        "id": asset.id,
        "asset_type": asset.asset_type,
        "position": asset.position,
        "filename": asset.filename,
        "mime_type": asset.mime_type,
        "byte_size": asset.byte_size,
        "source_url": asset.source_url,
    }


def _instagram_summary(post, assets: list | None = None) -> dict:
    slides = [asset for asset in (assets or []) if asset.asset_type == "slide"]
    pdf_asset = next((asset for asset in (assets or []) if asset.asset_type == "pdf"), None)
    return {
        "id": post.id,
        "title": post.title,
        "slug": post.slug,
        "caption": post.caption,
        "category_id": post.category_id,
        "tags": post.tags or [],
        "status": post.status,
        "source_url": post.source_url,
        "source_info": post.source_info,
        "slide_count": post.slide_count,
        "cover_asset_id": slides[0].id if slides else None,
        "pdf_asset_id": pdf_asset.id if pdf_asset else None,
        "published_at": post.published_at,
        "created_at": post.created_at,
        "updated_at": post.updated_at,
    }


def _instagram_post_dict(post, assets: list) -> dict:
    data = _instagram_summary(post, assets)
    data["slide_notes"] = post.slide_notes or []
    data["slides"] = [_instagram_asset_dict(asset) for asset in assets if asset.asset_type == "slide"]
    data["pdf_asset"] = next(
        (_instagram_asset_dict(asset) for asset in assets if asset.asset_type == "pdf"),
        None,
    )
    return data


def _resolve_slide_urls(dom_dump: str | None, slide_urls: list[str] | None) -> list[str]:
    cleaned_urls = [url.strip() for url in (slide_urls or []) if url and url.strip()]
    if cleaned_urls:
        return cleaned_urls
    if dom_dump:
        return _extract_image_urls(dom_dump)
    return []


def _normalize_instagram_url(source_url: str) -> str:
    value = (source_url or "").strip()
    if not value:
        raise ValueError("Debes indicar una URL de Instagram.")

    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or "instagram.com" not in parsed.netloc.lower():
        raise ValueError("La URL debe ser una publicacion publica de Instagram.")

    clean_path = "/" + "/".join(part for part in parsed.path.split("/") if part)
    if not re.match(r"^/(p|reel|tv)/[^/]+$", clean_path):
        raise ValueError("La URL debe apuntar a un post, reel o TV publico de Instagram.")

    return f"https://www.instagram.com{clean_path}/"


def _fetch_public_html(source_url: str) -> str:
    response = requests.get(source_url, headers=_INSTAGRAM_HEADERS, timeout=20)
    response.raise_for_status()
    return response.text


def _extract_public_post_data(html: str, source_url: str) -> dict:
    title = _extract_meta(html, "og:title") or _extract_tag_title(html)
    description = _extract_meta(html, "og:description") or _extract_meta(html, "description")
    meta_image = _extract_meta(html, "og:image") or _extract_meta(html, "og:image:secure_url")

    image_urls = []
    if meta_image:
        image_urls.append(meta_image)
    image_urls.extend(_extract_public_slide_urls(html))
    caption = _caption_from_description(description)
    return {
        "source_url": source_url,
        "title": title or "",
        "caption": caption,
        "text": caption or title or "",
        "image_urls": _dedupe_urls(image_urls),
    }


def _extract_instagram_import_payload(source_url: str) -> dict:
    normalized_url = _normalize_instagram_url(source_url)
    try:
        html = _fetch_public_html(normalized_url)
    except requests.RequestException:
        html = ""

    extracted = _extract_public_post_data(html, normalized_url)
    embed_payload = _extract_embed_post_data(normalized_url)
    merged = _merge_instagram_post_data(extracted, embed_payload)

    slide_alt_map = _extract_slide_alt_map(embed_payload.get("embed_html", ""))
    embed_slide_data = [
        {"url": url, "alt": slide_alt_map.get(_slide_cache_key(url), "")}
        for url in (embed_payload.get("image_urls") or [])
    ]
    slide_count = embed_payload.get("slide_count") or len(embed_slide_data) or len(merged.get("image_urls") or [])
    public_slide_data = _collect_public_slide_data(normalized_url, slide_count)
    slide_data = _merge_slide_data(embed_slide_data, public_slide_data, slide_count)

    if not slide_data:
        slide_data = [{"url": url, "alt": ""} for url in (merged.get("image_urls") or [])]

    slide_urls = _dedupe_urls([item.get("url", "") for item in slide_data])
    if not slide_urls:
        raise ValueError("No se pudieron resolver las imagenes del post de Instagram.")

    title = _best_import_title(merged.get("caption", ""), merged.get("title", ""), normalized_url)
    caption = merged.get("caption") or merged.get("text") or title
    slide_notes = _build_import_slide_notes(caption, slide_data or [{"url": url, "alt": ""} for url in slide_urls])
    return {
        "source_url": normalized_url,
        "title": title,
        "caption": caption,
        "slide_urls": slide_urls,
        "slide_notes": slide_notes,
    }


def _extract_meta(html: str, key: str) -> str:
    for raw_tag in re.finditer(r"<meta\b[^>]*>", html, flags=re.IGNORECASE):
        tag = raw_tag.group(0)
        attrs = {
            match.group(1).lower(): _clean_text(match.group(2))
            for match in re.finditer(r"([a-zA-Z_:][\w:.-]*)\s*=\s*[\"'](.*?)[\"']", tag, flags=re.DOTALL)
        }
        if attrs.get("property", "").lower() == key.lower() or attrs.get("name", "").lower() == key.lower():
            content = attrs.get("content", "")
            if content:
                return content
    return ""


def _extract_tag_title(html: str) -> str:
    lowered = html.lower()
    start = lowered.find("<title>")
    if start < 0:
        return ""
    start += len("<title>")
    end = lowered.find("</title>", start)
    if end < 0:
        return ""
    return _clean_text(html[start:end])


def _caption_from_description(value: str) -> str:
    text = _clean_text(value)
    if not text:
        return ""
    quoted = re.search(r':\s*"(.*)"$', text)
    if quoted:
        return quoted.group(1).strip()
    if ": " in text and " on Instagram" in text:
        return text.split(": ", 1)[1].strip()
    return text


def _extract_embed_post_data(source_url: str) -> dict:
    embed_html = _render_instagram_embed_dom(source_url)
    if not embed_html:
        return {}
    username = _extract_embed_username(embed_html)
    caption = _extract_embed_caption(embed_html)
    title = f"Instagram de @{username}" if username else "Instagram"
    return {
        "title": title,
        "caption": caption,
        "text": caption or title,
        "image_urls": _extract_embed_slide_urls(embed_html),
        "slide_count": _extract_embed_slide_count(embed_html),
        "embed_html": embed_html,
    }


def _merge_instagram_post_data(extracted: dict, embed_payload: dict) -> dict:
    merged = dict(extracted)
    merged["title"] = merged.get("title") or ""
    merged["caption"] = merged.get("caption") or ""
    if _looks_like_instagram_placeholder(merged["title"]):
        merged["title"] = embed_payload.get("title", "") or merged["title"]
    if _looks_like_instagram_placeholder(merged["caption"]):
        merged["caption"] = embed_payload.get("caption", "") or merged["caption"]
    merged["text"] = merged.get("caption") or embed_payload.get("caption") or merged.get("title") or embed_payload.get("title") or ""
    merged["image_urls"] = _dedupe_urls((merged.get("image_urls") or []) + (embed_payload.get("image_urls") or []))
    return merged


def _looks_like_instagram_placeholder(value: str) -> bool:
    text = _clean_text(value)
    if not text:
        return True
    lowered = text.lower()
    return lowered in {"instagram", "publicacion de instagram"}


def _extract_embed_username(embed_html: str) -> str:
    for pattern in (
        r'<span class="UsernameText">([^<]+)</span>',
        r'<a class="CaptionUsername"[^>]*>([^<]+)</a>',
    ):
        match = re.search(pattern, embed_html)
        if match:
            return _clean_text(match.group(1))
    return ""


def _extract_embed_caption(embed_html: str) -> str:
    match = re.search(
        r'<div class="Caption">.*?</a><br><br>(.*?)(?:<div class="CaptionComments">|</div><div class="Footer">)',
        embed_html,
        flags=re.DOTALL,
    )
    if not match:
        return ""
    return _html_fragment_to_text(match.group(1))


def _html_fragment_to_text(value: str) -> str:
    text = re.sub(r"<br\s*/?>", "\n", value, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    return _clean_text(text)


def _find_edge_executable() -> str | None:
    for candidate in _EDGE_CANDIDATE_PATHS:
        if os.path.exists(candidate):
            return candidate
    return None


def _render_instagram_embed_dom(source_url: str) -> str:
    edge_path = _find_edge_executable()
    if edge_path is None:
        return ""
    embed_url = source_url.rstrip("/") + "/embed/captioned/"
    try:
        completed = subprocess.run(
            [
                edge_path,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--proxy-server=http://internet.ford.com:83",
                f"--virtual-time-budget={_EDGE_RENDER_TIMEOUT_MS}",
                "--dump-dom",
                embed_url,
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=_EDGE_RENDER_TIMEOUT_S,
        )
    except Exception:
        return ""
    return completed.stdout or ""


def _render_public_post_dom(source_url: str, img_index: int, edge_path: str) -> str:
    try:
        completed = subprocess.run(
            [
                edge_path,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--proxy-server=http://internet.ford.com:83",
                f"--virtual-time-budget={_EDGE_RENDER_TIMEOUT_MS}",
                "--dump-dom",
                f"{source_url.rstrip('/')}/?img_index={img_index}&hl=es",
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=_EDGE_RENDER_TIMEOUT_S,
        )
    except Exception:
        return ""
    return completed.stdout or ""


def _extract_embed_slide_urls(embed_html: str) -> list[str]:
    matches = re.findall(r'https://scontent-[^"\s<>]+', embed_html)
    candidates = []
    for match in matches:
        url = unescape(match)
        if not _is_instagram_slide_url(url):
            continue
        if url not in candidates:
            candidates.append(url)

    best_by_key = {}
    for url in candidates:
        cache_key = _slide_cache_key(url)
        previous = best_by_key.get(cache_key)
        if previous is None or _slide_quality_score(url) > _slide_quality_score(previous):
            best_by_key[cache_key] = url

    ordered = list(best_by_key.values())
    ordered.sort(key=_slide_sort_key)
    return ordered


def _extract_embed_slide_count(embed_html: str) -> int:
    dot_count = len(re.findall(r'class="_acnb(?: _acnf)?"', embed_html))
    if dot_count:
        return dot_count
    return len(re.findall(r'<li class="_adxi"', embed_html))


def _collect_public_slide_data(source_url: str, slide_count: int) -> list[dict]:
    if slide_count <= 1:
        return []
    edge_path = _find_edge_executable()
    if edge_path is None:
        return []

    discovered: dict[str, dict] = {}
    ordered_keys: list[str] = []
    max_index = max(slide_count, 12)
    for index in range(1, max_index + 1):
        dom = _render_public_post_dom(source_url, index, edge_path)
        if not dom:
            continue
        urls = _extract_public_slide_urls(dom)
        alt_map = _extract_slide_alt_map(dom)
        for url in urls:
            key = _slide_cache_key(url)
            existing = discovered.get(key, {"url": url, "alt": "", "index": index})
            if _slide_quality_score(url) > _slide_quality_score(existing["url"]):
                existing["url"] = url
            if not existing.get("alt") and alt_map.get(key):
                existing["alt"] = alt_map[key]
            existing["index"] = min(existing.get("index", index), index)
            discovered[key] = existing
            if key not in ordered_keys and "ig_cache_key=" in url:
                ordered_keys.append(key)
        if len(ordered_keys) >= slide_count:
            break

    for key in sorted(discovered, key=lambda item: (discovered[item].get("index", 999), _slide_sort_key(discovered[item]["url"]))):
        if key not in ordered_keys and "ig_cache_key=" in discovered[key]["url"]:
            ordered_keys.append(key)
    return [discovered[key] for key in ordered_keys if key in discovered][:slide_count]


def _extract_public_slide_urls(dom: str) -> list[str]:
    matches = re.findall(r'https://scontent-[^"\s<>]+', dom)
    candidates = []
    for match in matches:
        url = unescape(match)
        if not _is_instagram_slide_url(url):
            continue
        if url not in candidates:
            candidates.append(url)

    best = {}
    for url in candidates:
        key = _slide_cache_key(url)
        previous = best.get(key)
        if previous is None or _slide_quality_score(url) > _slide_quality_score(previous):
            best[key] = url
    return list(best.values())


def _slide_cache_key(url: str) -> str:
    match = re.search(r"ig_cache_key=([^&]+)", url)
    if match:
        return match.group(1)
    match = re.search(r"/(\d+_[^/?]+_n\.(?:jpg|jpeg|png|webp|avif))", url, re.IGNORECASE)
    if match:
        return match.group(1)
    return url


def _slide_quality_score(url: str) -> int:
    score = 0
    for pattern in (r"p(\d+)x(\d+)", r"s(\d+)x(\d+)"):
        match = re.search(pattern, url)
        if match:
            score = max(score, int(match.group(1)) * int(match.group(2)))
    if "dst-jpg_e35_tt6" in url:
        score += 2_000_000
    if "_nc_sid=58cdad" in url:
        score += 1_000_000
    return score


def _slide_sort_key(url: str) -> tuple[int, str]:
    numeric_parts = [int(part) for part in re.findall(r"/(\d+)_", url)]
    return (numeric_parts[0] if numeric_parts else 0, url)


def _is_instagram_slide_url(url: str) -> bool:
    lowered = url.lower()
    if "cdninstagram.com" not in lowered:
        return False
    if not any(ext in lowered for ext in (".jpg", ".jpeg", ".png", ".webp", ".avif")):
        return False
    if "t51.2885-19" in lowered:
        return False
    if "s150x150" in lowered or "s240x240" in lowered:
        return False
    return "_n." in lowered


def _extract_slide_alt_map(html_text: str) -> dict[str, str]:
    if not html_text:
        return {}
    parser = _InstagramImageParser()
    try:
        parser.feed(html_text)
    except Exception:
        return {}

    discovered = {}
    for image_attrs in parser.images:
        url = _best_image_tag_url(image_attrs)
        if not url:
            continue
        key = _slide_cache_key(url)
        alt_text = _clean_slide_alt_text(image_attrs.get("alt", ""))
        if alt_text and (key not in discovered or len(alt_text) > len(discovered[key])):
            discovered[key] = alt_text
        else:
            discovered.setdefault(key, "")
    return discovered


def _best_image_tag_url(image_attrs: dict[str, str]) -> str:
    candidates = []
    src = image_attrs.get("src", "")
    if src:
        candidates.append(unescape(src))
    srcset = image_attrs.get("srcset", "")
    if srcset:
        for chunk in srcset.split(","):
            candidate = chunk.strip().split(" ", 1)[0].strip()
            if candidate:
                candidates.append(unescape(candidate))

    best = ""
    for candidate in candidates:
        if not _is_instagram_slide_url(candidate):
            continue
        if not best or _slide_quality_score(candidate) > _slide_quality_score(best):
            best = candidate
    return best


def _merge_slide_data(embed_slide_data: list[dict], public_slide_data: list[dict], slide_count: int) -> list[dict]:
    merged = {}
    ordered_keys = []
    for source in (public_slide_data, embed_slide_data):
        for item in source:
            url = item.get("url", "")
            if not url:
                continue
            key = _slide_cache_key(url)
            existing = merged.get(key, {"url": url, "alt": ""})
            if _slide_quality_score(url) > _slide_quality_score(existing["url"]):
                existing["url"] = url
            if item.get("alt") and not existing.get("alt"):
                existing["alt"] = item["alt"]
            merged[key] = existing
            if key not in ordered_keys:
                ordered_keys.append(key)

    if not public_slide_data:
        ordered_keys.sort(key=lambda item: _slide_sort_key(merged[item]["url"]))

    results = [merged[key] for key in ordered_keys if key in merged]
    return results[:slide_count] if slide_count else results


def _build_import_slide_notes(caption: str, slide_data: list[dict]) -> list[dict[str, str]]:
    notes: list[dict[str, str]] = []
    for index, item in enumerate(slide_data, start=1):
        slide_text = _clean_slide_alt_text(item.get("alt", ""))
        if slide_text:
            notes.append({"title": _derive_slide_title(index, slide_text), "text": slide_text})
        else:
            notes.append(_fallback_slide_note(index, caption))
    return notes


def _fallback_slide_note(index: int, caption: str) -> dict[str, str]:
    summary = _caption_summary(caption)
    return {
        "title": f"Slide {index}",
        "text": summary or "Resumen del contenido del slide basado en el caption de la publicacion.",
    }


def _caption_summary(caption: str) -> str:
    cleaned = _clean_text(caption)
    if not cleaned:
        return ""
    chunks = []
    for part in re.split(r"\n\n+", cleaned):
        text = part.strip().replace("\n", " ")
        if not text or text.startswith("#"):
            continue
        chunks.append(text)
        if len(" ".join(chunks)) >= 260:
            break
    return " ".join(chunks)[:320].strip()


def _derive_slide_title(index: int, text: str) -> str:
    cleaned = _clean_text(text)
    if not cleaned:
        return f"Slide {index}"
    for candidate in (
        _extract_leading_heading(cleaned),
        re.split(r"\n|(?<!\d)[.!?](?:\s+|$)", cleaned, maxsplit=1)[0].strip(),
        cleaned.splitlines()[0].strip(),
    ):
        title = _normalize_slide_title(candidate)
        if title:
            return title
    return f"Slide {index}"


def _extract_leading_heading(text: str) -> str:
    tokens = text.split()
    heading_tokens = []
    for token in tokens:
        if _is_heading_token(token):
            heading_tokens.append(token)
            continue
        break
    return " ".join(heading_tokens).strip()


def _is_heading_token(token: str) -> bool:
    cleaned = token.strip(" \t\n\r\"'()[]{}:;,.!?-_/\\")
    if not cleaned:
        return False
    if cleaned.lower() in {"de", "del", "la", "el", "los", "las", "y", "con", "sin", "para", "por", "a", "en"}:
        return True
    letters = re.sub(r"[^A-Za-z]", "", cleaned)
    if letters and letters == letters.upper():
        return True
    return cleaned.replace(".", "").isdigit()


def _normalize_slide_title(value: str) -> str:
    title = _clean_text(value).strip(" :-")
    title = re.sub(r"\b(?:desliza|guarda|comparte)\b.*$", "", title, flags=re.IGNORECASE).strip(" :-,.;")
    for article in (" La", " El", " Los", " Las", " De", " Del", " En", " Y"):
        if title.endswith(article):
            title = title[:-len(article)].rstrip(" :-,.;")
            break
    if len(title) < 8:
        return ""
    if len(title) > 72:
        title = title[:72].rsplit(" ", 1)[0].strip()
    return title


def _clean_slide_alt_text(value: str) -> str:
    text = _clean_text(value)
    if not text:
        return ""
    for prefix in _SLIDE_ALT_PREFIXES:
        if text.lower().startswith(prefix.lower()):
            text = text[len(prefix):].lstrip(" :.-")
            break
    if len(text) > 500:
        shortened = text[:500].rsplit(" ", 1)[0].strip()
        text = shortened or text[:500].strip()
    return text


def _best_import_title(caption: str, title: str, source_url: str) -> str:
    candidate = _best_publication_title(caption, title)
    if candidate:
        return candidate
    shortcode = urlparse(source_url).path.rstrip("/").split("/")[-1]
    return f"Instagram {shortcode}" if shortcode else "Instagram"


def _best_publication_title(caption: str, title: str) -> str:
    for value in (caption, title):
        cleaned = _clean_text(value)
        if not cleaned:
            continue
        cleaned = re.sub(r"^\s*[\d.,]+\s+likes?,\s*[\d.,]+\s+comments?\s*-\s*[^:]+:\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = cleaned.strip(" \t\n\r\"'.,-:;!?")
        for line in cleaned.splitlines():
            candidate = re.sub(r"#\w+", "", line).strip(" \t\n\r\"'.,-:;!?")
            if len(candidate) >= 8:
                return candidate
    return ""


def _clean_text(value: str) -> str:
    text = unescape(value or "")
    text = text.replace("\\u0026", "&")
    text = text.replace("\\n", "\n")
    text = re.sub(r"\r\n?", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def _dedupe_urls(values: list[str]) -> list[str]:
    seen = set()
    items = []
    for value in values:
        url = (value or "").strip()
        if not url.startswith("http"):
            continue
        if url in seen:
            continue
        seen.add(url)
        items.append(url)
    return items


def _slugify_instagram_post(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    return slug[:72].strip("-") or "instagram-post"


async def _ensure_unique_instagram_slug(db: AsyncSession, base_slug: str) -> str:
    slug = base_slug or "instagram-post"
    index = 2
    while await repository.get_instagram_post_by_slug(db, slug):
        slug = f"{base_slug}-{index}"
        index += 1
    return slug


# ── Categories ────────────────────────────────────────────────────────────────

async def list_categories(db: AsyncSession) -> list[dict]:
    cats = await repository.list_categories(db)
    return [_cat_dict(c) for c in cats]


async def create_category(db: AsyncSession, body: CategoryIn) -> dict:
    existing = await repository.get_category_by_slug(db, body.slug)
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Slug already exists")
    cat = await repository.create_category(
        db, body.name, body.slug, body.parent_id, body.description, body.order
    )
    return _cat_dict(cat)


async def update_category(db: AsyncSession, category_id: int, body: CategoryIn) -> dict:
    existing_slug = await repository.get_category_by_slug(db, body.slug)
    if existing_slug and existing_slug.id != category_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Slug already exists")
    cat = await repository.update_category(
        db, category_id,
        name=body.name, slug=body.slug, parent_id=body.parent_id,
        description=body.description, order=body.order,
    )
    if not cat:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found")
    return _cat_dict(cat)


async def delete_category(db: AsyncSession, category_id: int) -> None:
    deleted = await repository.delete_category(db, category_id)
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found")


# ── Articles ──────────────────────────────────────────────────────────────────

async def list_articles(
    db: AsyncSession,
    status_filter: str | None,
    category_id: int | None,
    search: str | None,
    page: int,
    per_page: int,
) -> tuple[list[dict], int]:
    rows, total = await repository.list_articles(
        db, status=status_filter, category_id=category_id,
        search=search, page=page, per_page=per_page,
    )
    return [_article_summary(r) for r in rows], total


async def get_article(db: AsyncSession, article_id: int, require_published: bool = False) -> dict:
    art = await repository.get_article(db, article_id)
    if not art:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Article not found")
    if require_published and art.status != "published":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Article not found")
    return _article_dict(art)


async def create_article(db: AsyncSession, body: ArticleIn, author_id: int) -> dict:
    existing = await repository.get_article_by_slug(db, body.slug)
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Slug already exists")
    art = await repository.create_article(
        db, body.title, body.slug, body.body, body.category_id,
        body.tags, body.source_info, author_id,
    )
    return _article_dict(art)


async def update_article(db: AsyncSession, article_id: int, body: ArticleUpdateIn) -> dict:
    if body.slug:
        existing_slug = await repository.get_article_by_slug(db, body.slug)
        if existing_slug and existing_slug.id != article_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Slug already exists")
    fields = {k: v for k, v in body.model_dump().items() if v is not None}
    art = await repository.update_article(db, article_id, **fields)
    if not art:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Article not found")
    return _article_dict(art)


async def publish_article(db: AsyncSession, article_id: int) -> dict:
    art = await repository.set_article_status(
        db, article_id, "published", published_at=datetime.now(timezone.utc)
    )
    if not art:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Article not found")
    return _article_dict(art)


async def unpublish_article(db: AsyncSession, article_id: int) -> dict:
    art = await repository.set_article_status(db, article_id, "draft")
    if not art:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Article not found")
    return _article_dict(art)


async def delete_article(db: AsyncSession, article_id: int) -> None:
    deleted = await repository.delete_article(db, article_id)
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Article not found")


async def list_instagram_posts(
    db: AsyncSession,
    status_filter: str | None,
    category_id: int | None,
    search: str | None,
    page: int,
    per_page: int,
) -> tuple[list[dict], int]:
    rows, total = await repository.list_instagram_posts(
        db,
        status=status_filter,
        category_id=category_id,
        search=search,
        page=page,
        per_page=per_page,
    )
    result: list[dict] = []
    for row in rows:
        assets = await repository.list_instagram_assets(db, row.id)
        result.append(_instagram_summary(row, assets))
    return result, total


async def get_instagram_post(
    db: AsyncSession,
    post_id: int,
    require_published: bool = False,
) -> dict:
    post = await repository.get_instagram_post(db, post_id)
    if not post:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram post not found")
    if require_published and post.status != "published":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram post not found")
    assets = await repository.list_instagram_assets(db, post.id)
    return _instagram_post_dict(post, assets)


async def create_instagram_post(db: AsyncSession, body: InstagramPostIn, author_id: int) -> dict:
    existing = await repository.get_instagram_post_by_slug(db, body.slug)
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "Slug already exists")

    slide_urls = _resolve_slide_urls(body.dom_dump, body.slide_urls)
    if not slide_urls:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No slide URLs could be resolved")

    try:
        asset_bundle = await _run_blocking(
            _build_instagram_assets,
            body.slug,
            body.title,
            body.caption,
            slide_urls,
            [note.model_dump() for note in body.slide_notes],
        )
    except requests.RequestException as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Unable to download Instagram slides: {exc}")
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc))

    post = await repository.create_instagram_post(
        db,
        title=body.title,
        slug=body.slug,
        caption=body.caption,
        category_id=body.category_id,
        tags=body.tags,
        source_url=body.source_url,
        source_info=body.source_info,
        slide_notes=asset_bundle["slide_notes"],
        slide_count=asset_bundle["slide_count"],
        pdf_filename=asset_bundle["pdf_filename"],
        author_id=author_id,
    )
    await repository.replace_instagram_assets(
        db,
        post.id,
        [*asset_bundle["slide_assets"], asset_bundle["pdf_asset"]],
    )
    await db.commit()
    return await get_instagram_post(db, post.id)


async def import_instagram_post(db: AsyncSession, body: InstagramPostImportIn, author_id: int) -> dict:
    try:
        normalized_url = _normalize_instagram_url(body.source_url)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc))

    existing = await repository.get_instagram_post_by_source_url(db, normalized_url)
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "This Instagram post is already imported")

    try:
        # ── Prefer instagrapi (authenticated private API) ──────────────────────
        ig_client = await _integration_svc.get_instagram_client_for_user(db, author_id)
        if ig_client is not None:
            try:
                imported = await _run_blocking(
                    _instagram_client.fetch_post_payload, ig_client, normalized_url
                )
                logger.info("academy import: used instagrapi for %s", normalized_url)
            except Exception as ig_exc:
                logger.warning(
                    "academy import: instagrapi failed (%s), falling back to scraping", ig_exc
                )
                imported = await _run_blocking(_extract_instagram_import_payload, normalized_url)
        else:
            # ── Fallback: headless-browser scraping ────────────────────────────
            imported = await _run_blocking(_extract_instagram_import_payload, normalized_url)

        slug = await _ensure_unique_instagram_slug(db, _slugify_instagram_post(imported["title"]))
        asset_bundle = await _run_blocking(
            _build_instagram_assets,
            slug,
            imported["title"],
            imported["caption"],
            imported["slide_urls"],
            imported["slide_notes"],
        )
    except requests.RequestException as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Unable to import Instagram post: {exc}")
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc))

    post = await repository.create_instagram_post(
        db,
        title=imported["title"],
        slug=slug,
        caption=imported["caption"],
        category_id=body.category_id,
        tags=body.tags,
        source_url=normalized_url,
        source_info=body.source_info or "Instagram import automatico",
        slide_notes=asset_bundle["slide_notes"],
        slide_count=asset_bundle["slide_count"],
        pdf_filename=asset_bundle["pdf_filename"],
        author_id=author_id,
    )
    await repository.replace_instagram_assets(
        db,
        post.id,
        [*asset_bundle["slide_assets"], asset_bundle["pdf_asset"]],
    )
    await db.commit()
    return await get_instagram_post(db, post.id)


async def upload_import_instagram_post(
    db: AsyncSession,
    *,
    title: str,
    caption: str | None,
    source_url: str | None,
    category_id: int | None,
    tags: list[str],
    source_info: str | None,
    slide_files: list[tuple[str, bytes]],
    author_id: int,
) -> dict:
    """Import an Instagram post from uploaded images instead of scraping."""
    if source_url:
        try:
            source_url = _normalize_instagram_url(source_url)
        except ValueError:
            pass
        existing = await repository.get_instagram_post_by_source_url(db, source_url)
        if existing:
            raise HTTPException(status.HTTP_409_CONFLICT, "This post is already imported")

    slug = await _ensure_unique_instagram_slug(db, _slugify_instagram_post(title))

    try:
        asset_bundle = await _run_blocking(
            _build_instagram_assets_from_uploads,
            slug,
            title,
            caption,
            slide_files,
        )
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc))

    post = await repository.create_instagram_post(
        db,
        title=title,
        slug=slug,
        caption=caption,
        category_id=category_id,
        tags=tags,
        source_url=source_url or "",
        source_info=source_info or "Importado manualmente",
        slide_notes=asset_bundle["slide_notes"],
        slide_count=asset_bundle["slide_count"],
        pdf_filename=asset_bundle["pdf_filename"],
        author_id=author_id,
    )
    await repository.replace_instagram_assets(
        db,
        post.id,
        [*asset_bundle["slide_assets"], asset_bundle["pdf_asset"]],
    )
    await db.commit()
    return await get_instagram_post(db, post.id)


async def update_instagram_post(db: AsyncSession, post_id: int, body: InstagramPostUpdateIn) -> dict:
    post = await repository.get_instagram_post(db, post_id)
    if not post:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram post not found")

    provided = body.model_dump(exclude_unset=True)

    if "slug" in provided and provided["slug"]:
        existing_slug = await repository.get_instagram_post_by_slug(db, provided["slug"])
        if existing_slug and existing_slug.id != post_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Slug already exists")

    current_assets = await repository.list_instagram_assets(db, post_id)
    current_slide_urls = [asset.source_url for asset in current_assets if asset.asset_type == "slide" and asset.source_url]

    next_title = provided["title"] if "title" in provided else post.title
    next_slug = provided["slug"] if "slug" in provided else post.slug
    next_caption = provided["caption"] if "caption" in provided else post.caption

    fields = {k: v for k, v in provided.items() if k not in {"slide_urls", "slide_notes", "dom_dump"}}
    rebuild_assets = any(key in provided for key in {"title", "slug", "caption", "slide_urls", "slide_notes", "dom_dump"})

    if rebuild_assets:
        slide_urls = _resolve_slide_urls(provided.get("dom_dump"), provided.get("slide_urls")) or current_slide_urls
        if not slide_urls:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No slide URLs could be resolved")
        slide_notes_input = provided.get("slide_notes", post.slide_notes or [])
        try:
            asset_bundle = await _run_blocking(
                _build_instagram_assets,
                next_slug,
                next_title,
                next_caption,
                slide_urls,
                slide_notes_input,
            )
        except requests.RequestException as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Unable to download Instagram slides: {exc}")
        except ValueError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc))

        fields["slide_notes"] = asset_bundle["slide_notes"]
        fields["slide_count"] = asset_bundle["slide_count"]
        fields["pdf_filename"] = asset_bundle["pdf_filename"]
        await repository.update_instagram_post(db, post_id, **fields)
        await repository.replace_instagram_assets(
            db,
            post_id,
            [*asset_bundle["slide_assets"], asset_bundle["pdf_asset"]],
        )
    else:
        await repository.update_instagram_post(db, post_id, **fields)

    await db.commit()
    return await get_instagram_post(db, post_id)


async def publish_instagram_post(db: AsyncSession, post_id: int) -> dict:
    post = await repository.set_instagram_post_status(
        db,
        post_id,
        "published",
        published_at=datetime.now(timezone.utc),
    )
    if not post:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram post not found")
    return await get_instagram_post(db, post_id)


async def unpublish_instagram_post(db: AsyncSession, post_id: int) -> dict:
    post = await repository.set_instagram_post_status(db, post_id, "draft", published_at=None)
    if not post:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram post not found")
    return await get_instagram_post(db, post_id)


async def delete_instagram_post(db: AsyncSession, post_id: int) -> None:
    deleted = await repository.delete_instagram_post(db, post_id)
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram post not found")


async def get_instagram_asset(
    db: AsyncSession,
    asset_id: int,
    require_published: bool = False,
) -> tuple[bytes, str, str]:
    asset = await repository.get_instagram_asset(db, asset_id)
    if not asset:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram asset not found")
    post = await repository.get_instagram_post(db, asset.post_id)
    if not post:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram post not found")
    if require_published and post.status != "published":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Instagram asset not found")
    return asset.data, asset.mime_type, asset.filename


# ── Documents (biblioteca de PDFs de formación) ──────────────────────────────


def _slugify_course(course: str) -> str:
    plain = unicodedata.normalize("NFKD", course or "").encode("ascii", "ignore").decode()
    value = re.sub(r"[^a-zA-Z0-9]+", "-", plain).strip("-").lower()
    return (value or "general")[:120]


def _safe_pdf_name(name: str) -> str:
    base = Path(name or "documento.pdf").name
    base = re.sub(r"[\\/\x00-\x1f]", "-", base).strip().strip(".")
    if not base.lower().endswith(".pdf"):
        base += ".pdf"
    return base[:300]


async def upload_documents(db: AsyncSession, course: str, files: list) -> dict:
    """Guarda varios PDFs en una temática (curso) y los indexa en la biblioteca."""
    from sqlalchemy import func, select

    from app.modules.academy.models import AcademyDocument

    course_name = (course or "").strip() or "General"
    if len(course_name) > 150:
        raise HTTPException(status_code=422, detail="La temática no puede superar 150 caracteres")
    if not files:
        raise HTTPException(status_code=422, detail="Selecciona al menos un PDF")

    root = _doc_root()
    folder = root / _slugify_course(course_name)
    folder.mkdir(parents=True, exist_ok=True)
    max_order = (await db.execute(
        select(func.max(AcademyDocument.sort_order)).where(AcademyDocument.course == course_name)
    )).scalar_one_or_none()
    order = int(max_order or 0)

    created = updated = 0
    saved: list[dict] = []
    skipped: list[str] = []
    for upload in files:
        original = upload.filename or "documento.pdf"
        if not original.lower().endswith(".pdf"):
            skipped.append(original)
            continue
        data = await upload.read()
        if not data or not data.startswith(b"%PDF"):
            skipped.append(original)
            continue
        filename = _safe_pdf_name(original)
        dest = folder / filename
        counter = 2
        while dest.exists():
            dest = folder / f"{Path(filename).stem}-{counter}.pdf"
            counter += 1
        dest.write_bytes(data)
        rel = dest.relative_to(root).as_posix()
        values = {
            "title": dest.stem.replace("_", " ").strip()[:300],
            "course": course_name[:150],
            "filename": dest.name[:320],
            "size_bytes": len(data),
            "sha256": _sha256_file(dest),
            "sort_order": order,
        }
        existing = await repository.get_document_by_rel_path(db, rel)
        if existing:
            for key, value in values.items():
                setattr(existing, key, value)
            updated += 1
        else:
            db.add(AcademyDocument(rel_path=rel, **values))
            created += 1
        order += 1
        saved.append({"title": values["title"], "filename": values["filename"], "size_bytes": len(data)})
    await db.commit()
    return {
        "created": created,
        "updated": updated,
        "total": created + updated,
        "skipped": skipped,
        "course": course_name,
        "files": saved,
    }

async def move_document(db: AsyncSession, doc_id: int, course: str) -> dict:
    """Mueve un PDF a otra carpeta (temática) actualizando el registro."""
    from sqlalchemy import func, select

    from app.modules.academy.models import AcademyDocument

    doc = await repository.get_document(db, doc_id)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Documento no encontrado")

    course_name = (course or "").strip()
    if not course_name:
        raise HTTPException(status_code=422, detail="Indica la carpeta de destino")
    if len(course_name) > 150:
        raise HTTPException(status_code=422, detail="La temática no puede superar 150 caracteres")
    if course_name == doc.course:
        return {"moved": False, "id": doc.id, "course": doc.course, "filename": doc.filename}

    root = _doc_root()
    src = (root / doc.rel_path).resolve()
    if src != root and root not in src.parents:
        raise HTTPException(status_code=400, detail="Ruta de documento inválida")
    if not src.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="El fichero no existe en el servidor",
        )

    folder = root / _slugify_course(course_name)
    folder.mkdir(parents=True, exist_ok=True)
    filename = _safe_pdf_name(doc.filename)
    dest = folder / filename
    counter = 2
    while dest.exists():
        dest = folder / f"{Path(filename).stem}-{counter}.pdf"
        counter += 1

    shutil.move(str(src), str(dest))

    max_order = (await db.execute(
        select(func.max(AcademyDocument.sort_order)).where(AcademyDocument.course == course_name)
    )).scalar_one_or_none()

    doc.course = course_name[:150]
    doc.filename = dest.name[:320]
    doc.rel_path = dest.relative_to(root).as_posix()
    doc.sort_order = int(max_order or 0) + 1
    await db.commit()
    await db.refresh(doc)

    # Limpia la carpeta de origen si se ha quedado vacía.
    try:
        if src.parent != root and src.parent.is_dir() and not any(src.parent.iterdir()):
            src.parent.rmdir()
    except OSError:
        pass

    return {"moved": True, "id": doc.id, "course": doc.course, "filename": doc.filename}


async def delete_document(db: AsyncSession, doc_id: int) -> dict:
    """Elimina un PDF de la biblioteca (registro y fichero)."""
    doc = await repository.get_document(db, doc_id)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Documento no encontrado")

    root = _doc_root()
    path = (root / doc.rel_path).resolve()
    if path != root and root not in path.parents:
        raise HTTPException(status_code=400, detail="Ruta de documento inválida")

    await db.delete(doc)
    await db.commit()

    try:
        if path.is_file():
            path.unlink()
        if path.parent != root and path.parent.is_dir() and not any(path.parent.iterdir()):
            path.parent.rmdir()
    except OSError:
        pass

    return {"deleted": True, "id": doc_id}


def _doc_root() -> Path:
    return Path(settings.ACADEMY_DOCS_DIR).resolve()


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _doc_dict(doc) -> dict:
    return {
        "id": doc.id,
        "title": doc.title,
        "course": doc.course,
        "filename": doc.filename,
        "mime": doc.mime,
        "size_bytes": doc.size_bytes,
        "sha256": doc.sha256,
        "summary": doc.summary,
        "tags": doc.tags or [],
        "sort_order": doc.sort_order,
        "created_at": doc.created_at,
        "updated_at": doc.updated_at,
    }


async def list_documents(db: AsyncSession, search: str | None = None, course: str | None = None) -> dict:
    rows = await repository.list_documents(db, search=search, course=course)
    courses = await repository.list_document_courses(db)
    return {"items": [_doc_dict(r) for r in rows], "courses": courses, "total": len(rows)}


async def get_document(db: AsyncSession, doc_id: int):
    return await repository.get_document(db, doc_id)


def document_abs_path(doc) -> Path:
    root = _doc_root()
    path = (root / doc.rel_path).resolve()
    if root != path and root not in path.parents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ruta de documento inválida")
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fichero no encontrado en el servidor")
    return path


def sign_document_link(doc_id: int, ttl_seconds: int = 900) -> str:
    exp = int(time.time()) + ttl_seconds
    msg = f"{doc_id}:{exp}".encode()
    sig = hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()
    return f"/api/v1/academy/documents/{doc_id}/file?e={exp}&t={sig}"


def verify_document_signature(doc_id: int, exp: int, sig: str) -> bool:
    if not sig or exp < int(time.time()):
        return False
    expected = hmac.new(settings.SECRET_KEY.encode(), f"{doc_id}:{exp}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig)


async def reindex_documents(db: AsyncSession) -> dict:
    from app.modules.academy.models import AcademyDocument

    root = _doc_root()
    if not root.is_dir():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Carpeta de documentos no disponible: {settings.ACADEMY_DOCS_DIR}",
        )
    files = sorted(p for p in root.rglob("*") if p.is_file() and p.suffix.lower() == ".pdf")
    created = updated = 0
    for order, path in enumerate(files):
        rel = path.relative_to(root).as_posix()
        parts = rel.split("/")
        data = {
            "title": path.stem.replace("_", " ").strip()[:300],
            "course": (parts[0] if len(parts) > 1 else "General")[:150],
            "filename": path.name[:320],
            "size_bytes": path.stat().st_size,
            "sha256": _sha256_file(path),
            "sort_order": order,
        }
        existing = await repository.get_document_by_rel_path(db, rel)
        if existing:
            if any(getattr(existing, k) != v for k, v in data.items()):
                for k, v in data.items():
                    setattr(existing, k, v)
                updated += 1
        else:
            db.add(AcademyDocument(rel_path=rel, **data))
            created += 1
    await db.commit()
    return {"created": created, "updated": updated, "total": len(files), "root": str(root)}
