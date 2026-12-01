"""
Thin instagrapi wrapper for use inside the FastAPI backend.

All public functions in this module are **synchronous** and must be called
from a thread pool (e.g. via asyncio.get_running_loop().run_in_executor or
the _run_blocking helper used in academy/service.py).

The module degrades gracefully when instagrapi is not installed: ``is_available()``
returns False and the callers fall back to the HTML-scraping path.
"""
from __future__ import annotations

import logging

logger = logging.getLogger(__name__)

# ── Optional dependency ────────────────────────────────────────────────────────

try:
    from instagrapi import Client  # type: ignore[import-untyped]
    from instagrapi.exceptions import (  # type: ignore[import-untyped]
        BadCredentials,
        LoginRequired,
    )
    _AVAILABLE = True
except ImportError:
    _AVAILABLE = False
    Client = None  # type: ignore[misc,assignment]
    BadCredentials = LoginRequired = Exception  # type: ignore[misc,assignment]


# ── Public helpers ─────────────────────────────────────────────────────────────

def is_available() -> bool:
    """Return True if instagrapi is installed and usable."""
    return _AVAILABLE


def build_and_login(
    email: str,
    password: str,
    session_data: dict | None = None,
) -> tuple["Client", dict]:  # type: ignore[type-arg]
    """
    Return an authenticated instagrapi ``Client`` and its serialised session dict.

    If ``session_data`` is provided (a previously stored session), attempt to
    reuse it first; falls back to a fresh login when the session has expired.

    Raises ``RuntimeError`` when instagrapi is not installed.
    Propagates ``BadCredentials`` / ``ChallengeRequired`` on login failure.

    **Must be called from a thread, not from the async event loop.**
    """
    if not _AVAILABLE:
        raise RuntimeError(
            "instagrapi is not installed — rebuild the backend image after "
            "adding 'instagrapi>=2.1.0' to requirements.txt"
        )

    cl = Client()
    cl.delay_range = [1, 3]

    if session_data:
        try:
            cl.set_settings(session_data)
            cl.get_timeline_feed()          # lightweight session-validity probe
            logger.info("instagram: reused cached session for %s", email)
            return cl, cl.get_settings()
        except LoginRequired:
            logger.info("instagram: session expired for %s — re-logging in", email)
        except Exception as exc:
            logger.warning("instagram: session probe failed (%s) — re-logging in", exc)

    logger.info("instagram: fresh login for %s", email)
    cl.login(email, password)
    return cl, cl.get_settings()


def build_from_session(
    email: str,
    session_data: dict,
) -> tuple["Client", dict]:  # type: ignore[type-arg]
    """
    Build an authenticated client **only** from session data.
    Unlike ``build_and_login`` this NEVER falls back to a password login.

    Raises ``RuntimeError`` when instagrapi is not installed.
    Raises ``ValueError`` when the session is invalid or expired.

    **Must be called from a thread, not from the async event loop.**
    """
    if not _AVAILABLE:
        raise RuntimeError(
            "instagrapi is not installed — rebuild the backend image after "
            "adding 'instagrapi>=2.1.0' to requirements.txt"
        )

    cl = Client()
    cl.delay_range = [1, 3]
    cl.set_settings(session_data)
    try:
        cl.get_timeline_feed()
    except LoginRequired:
        raise ValueError("Instagram session expired — upload a fresh one")
    except Exception as exc:
        raise ValueError(f"Instagram session invalid: {exc}")
    logger.info("instagram: session-only login ok for %s", email)
    return cl, cl.get_settings()


def fetch_post_payload(cl: "Client", source_url: str) -> dict:  # type: ignore[type-arg]
    """
    Fetch an Instagram post via the authenticated client and return a payload
    dict compatible with the scraping-based ``_extract_instagram_import_payload``
    in ``academy/service.py``::

        {
            "source_url": str,
            "title":      str,           # first line of caption (max 120 chars)
            "caption":    str,           # full caption text
            "slide_urls": list[str],     # direct CDN image URLs
            "slide_notes": None,         # generated later from caption
        }

    Raises ``ValueError`` when no images can be found in the post.

    **Must be called from a thread, not from the async event loop.**
    """
    media_pk = cl.media_pk_from_url(source_url)
    media = cl.media_info(media_pk)

    caption: str = media.caption_text or ""
    username: str = media.user.username if media.user else ""

    first_line = caption.split("\n")[0].strip()
    title = first_line[:120] if first_line else (f"@{username}" if username else "Instagram")

    # Collect slide image URLs
    slide_urls: list[str] = []
    if media.media_type == 8:  # Album / carousel
        for resource in media.resources:
            url = resource.thumbnail_url
            if url:
                slide_urls.append(str(url))
    else:
        url = media.thumbnail_url
        if url:
            slide_urls.append(str(url))

    if not slide_urls:
        raise ValueError("No se encontraron imagenes en este post de Instagram.")

    logger.info(
        "instagram: fetched post %s — %d slide(s), title=%r",
        source_url,
        len(slide_urls),
        title,
    )
    return {
        "source_url": source_url,
        "title": title,
        "caption": caption,
        "slide_urls": slide_urls,
        "slide_notes": None,  # _normalize_slide_notes generates these from caption
    }
