"""
Intervals.icu REST client.

Authentication: HTTP Basic Auth with username="API_KEY" and the athlete's API key.
All network calls are synchronous (requests) — this module runs inside Celery tasks,
not inside async FastAPI request handlers.
"""
from datetime import date

import requests

_BASE = "https://intervals.icu/api/v1"
_TIMEOUT = 120


def _session(api_key: str) -> requests.Session:
    s = requests.Session()
    s.auth = ("API_KEY", api_key)
    # Proxy settings (HTTP_PROXY/HTTPS_PROXY) are read from env vars automatically.
    # NO_PROXY excludes internal container hostnames.
    return s


def fetch_ftp(athlete_id: str, api_key: str) -> float:
    """
    Returns the athlete's cycling FTP from their Intervals.icu profile.
    Checks sport-specific settings first, falls back to the global value.
    """
    resp = _session(api_key).get(f"{_BASE}/athlete/{athlete_id}", timeout=30)
    resp.raise_for_status()
    profile = resp.json()
    for sport in profile.get("sportSettings") or []:
        if (sport.get("type") or "").lower() == "ride" and sport.get("ftp"):
            return float(sport["ftp"])
    return float(profile.get("ftp") or 0)


def fetch_activities(
    athlete_id: str, api_key: str, oldest: date, newest: date
) -> list[dict]:
    """Returns all activities in the date range (cycling, running, etc.)."""
    resp = _session(api_key).get(
        f"{_BASE}/athlete/{athlete_id}/activities",
        params={"oldest": oldest.isoformat(), "newest": newest.isoformat()},
        timeout=_TIMEOUT,
    )
    resp.raise_for_status()
    return [
        a for a in (resp.json() or [])
        if isinstance(a, dict) and a.get("type")  # only filter out null types
    ]


def fetch_wellness(
    athlete_id: str, api_key: str, oldest: date, newest: date
) -> list[dict]:
    """Returns daily wellness records (CTL/ATL/TSB/HRV/resting HR) in the date range."""
    resp = _session(api_key).get(
        f"{_BASE}/athlete/{athlete_id}/wellness",
        params={"oldest": oldest.isoformat(), "newest": newest.isoformat()},
        timeout=_TIMEOUT,
    )
    resp.raise_for_status()
    data = resp.json()
    return data if isinstance(data, list) else []


def fetch_activity_streams(athlete_id: str, api_key: str, activity_id: str) -> dict:
    """Fetch per-second channel data for a single activity.

    Returns a dict of channel_name -> list of values, e.g.:
      {"time": [0,1,2,...], "watts": [150,155,...], "heartrate": [140,142,...], ...}
    Returns an empty dict if the activity has no stream data.
    """
    resp = _session(api_key).get(
        f"{_BASE}/activity/{activity_id}/streams",
        timeout=_TIMEOUT,
    )
    if resp.status_code == 404:
        return {}
    resp.raise_for_status()
    data = resp.json()
    if not isinstance(data, list):
        return {}
    return {
        item["type"]: item["data"]
        for item in data
        if item.get("type") and item.get("data") and not item.get("allNull")
    }


def verify(athlete_id: str, api_key: str) -> None:
    """Raises requests.HTTPError if credentials are invalid."""
    resp = _session(api_key).get(f"{_BASE}/athlete/{athlete_id}", timeout=30)
    resp.raise_for_status()
