"""
Garmin Connect client wrapper.

Stores OAuth tokens in encrypted_data alongside credentials so re-authentication
is transparent on subsequent syncs. If the library is not installed the module
degrades gracefully — all public functions raise RuntimeError with a clear message.

MFA support (login_start / login_complete_mfa):
  When Garmin requires two-factor authentication the standard login() call would
  fail with "MFA Required but no prompt_mfa mechanism supplied". Instead callers
  that need interactive MFA should use login_start() which returns normally when a
  cached token works, or raises GarminMFARequired(session_id) when a TOTP/email
  code is needed.  The caller stores the session_id and later calls
  login_complete_mfa(session_id, code) to finish authentication.
"""
import json
import queue
import shutil
import tempfile
import threading
import time
from datetime import date, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

try:
    from garminconnect import Garmin, GarminConnectTooManyRequestsError

    _AVAILABLE = True
except ImportError:  # pragma: no cover
    _AVAILABLE = False
    Garmin = None  # type: ignore
    GarminConnectTooManyRequestsError = RuntimeError  # type: ignore

_NOT_INSTALLED = (
    "garminconnect library is not installed. "
    "Add it to requirements.txt and rebuild the backend container."
)


def _require() -> None:
    if not _AVAILABLE:
        raise RuntimeError(_NOT_INSTALLED)


# ── MFA session store ──────────────────────────────────────────────────────────
# Maps session_id → {code_queue, result_queue, thread, tmpdir}
_MFA_SESSIONS: dict[str, dict] = {}


class GarminMFARequired(Exception):
    """Raised by login_start() when Garmin demands a second-factor code."""

    def __init__(self, session_id: str) -> None:
        self.session_id = session_id
        super().__init__(f"MFA required — session_id={session_id}")


def login_start(credentials: dict) -> tuple[Any, dict]:
    """
    Attempt Garmin authentication with MFA support.

    1. If a cached OAuth token exists and is valid, logs in silently and returns
       (api_client, updated_credentials) — same as login().
    2. If a fresh credential login is required and Garmin sends an MFA challenge,
       raises GarminMFARequired(session_id).  The caller should store session_id
       and later call login_complete_mfa(session_id, code).
    3. If a fresh login succeeds without MFA, returns (api_client, updated_credentials).
    """
    _require()

    email = (credentials.get("email") or "").strip()
    password = (credentials.get("password") or "").strip()
    garmin_token = credentials.get("garmin_token")

    if not email or not password:
        raise ValueError("Garmin credentials require both email and password")

    tmpdir = Path(tempfile.mkdtemp())
    token_dir = tmpdir / "tokens"
    token_dir.mkdir()
    mfa_session_stored = False

    try:
        # ── Phase 1: try cached token (fast, no MFA) ──────────────────────────
        if garmin_token and isinstance(garmin_token, dict) and "garmin_tokens.json" in garmin_token:
            content = garmin_token["garmin_tokens.json"]
            (token_dir / "garmin_tokens.json").write_text(
                json.dumps(content) if not isinstance(content, str) else content
            )
            try:
                api = Garmin()
                api.login(str(token_dir))
                updated_token = {
                    f.name: json.loads(f.read_text())
                    for f in token_dir.iterdir()
                    if f.suffix == ".json"
                } or garmin_token
                return api, {**credentials, "garmin_token": updated_token}
            except Exception:
                pass  # token stale or invalid — fall through to password login

        # ── Phase 2: fresh password login — may require MFA ───────────────────
        session_id = str(uuid4())
        code_queue: queue.Queue[str] = queue.Queue()
        result_queue: queue.Queue = queue.Queue()
        mfa_event = threading.Event()

        def _prompt_mfa() -> str:
            """Called by garminconnect on the background thread when MFA is needed."""
            mfa_event.set()
            try:
                return code_queue.get(timeout=300)  # block up to 5 min for user input
            except queue.Empty:
                raise RuntimeError("MFA timeout: no code provided within 5 minutes")

        def _do_login() -> None:
            try:
                api = Garmin(email=email, password=password, prompt_mfa=_prompt_mfa)
                api.login(str(token_dir))
                updated_token = {
                    f.name: json.loads(f.read_text())
                    for f in token_dir.iterdir()
                    if f.suffix == ".json"
                } or garmin_token
                result_queue.put(("ok", api, {**credentials, "garmin_token": updated_token}))
            except GarminConnectTooManyRequestsError:
                result_queue.put(("error", RuntimeError(
                    "Garmin está limitando los intentos desde esta IP. "
                    "Espera 15-30 minutos antes de reintentar."
                )))
            except Exception as exc:
                msg = str(exc)
                if "429" in msg or "Too Many Requests" in msg:
                    result_queue.put(("error", RuntimeError(
                        "Garmin está limitando los intentos desde esta IP. "
                        "Espera 15-30 minutos antes de reintentar."
                    )))
                else:
                    result_queue.put(("error", exc))

        t = threading.Thread(target=_do_login, daemon=True)
        t.start()

        # Wait up to 60 s for either: MFA challenge or login result
        deadline = time.time() + 60
        while time.time() < deadline:
            if mfa_event.is_set():
                _MFA_SESSIONS[session_id] = {
                    "code_queue": code_queue,
                    "result_queue": result_queue,
                    "thread": t,
                    "tmpdir": str(tmpdir),
                }
                mfa_session_stored = True
                raise GarminMFARequired(session_id)

            try:
                tag, *rest = result_queue.get(timeout=0.2)
                if tag == "error":
                    raise rest[0]
                return rest[0], rest[1]  # (api, updated_creds)
            except queue.Empty:
                continue

        raise RuntimeError("Garmin login timed out after 60 seconds")

    finally:
        # Clean up tmpdir unless the MFA session owns it
        if not mfa_session_stored:
            shutil.rmtree(str(tmpdir), ignore_errors=True)


def login_complete_mfa(session_id: str, code: str) -> tuple[Any, dict]:
    """
    Submit the OTP/TOTP code for a pending MFA session.

    Sends the code to the background thread that is blocked in _prompt_mfa(),
    waits for login to complete, and returns (api_client, updated_credentials).
    Raises ValueError if the session is not found, RuntimeError on timeout, or
    re-raises any Garmin exception (e.g. wrong code).
    """
    _require()

    session = _MFA_SESSIONS.pop(session_id, None)
    if session is None:
        raise ValueError(
            f"MFA session {session_id!r} not found or already completed. "
            "Please trigger verification again."
        )

    tmpdir = session.get("tmpdir")
    try:
        session["code_queue"].put(code)  # unblock the background thread

        try:
            tag, *rest = session["result_queue"].get(timeout=30)
        except queue.Empty:
            raise RuntimeError(
                "Garmin MFA login timed out (30 s) after submitting the code. "
                "Please try again."
            )

        if tag == "error":
            exc = rest[0]
            msg = str(exc)
            if "429" in msg or "Too Many Requests" in msg:
                raise RuntimeError(
                    "Garmin está limitando los intentos desde esta IP. "
                    "Espera 15-30 minutos antes de reintentar."
                )
            raise exc

        api, updated_creds = rest
        return api, updated_creds

    finally:
        if tmpdir:
            shutil.rmtree(tmpdir, ignore_errors=True)



def login(credentials: dict) -> tuple[Any, dict]:
    """
    Authenticate with Garmin Connect.

    Returns (api_client, updated_credentials) where updated_credentials contains
    the refreshed OAuth token — caller must persist it back to the DB.

    The temp directory holding the token file is cleaned up automatically; the
    api object retains its in-memory auth state for subsequent calls.
    """
    _require()

    email = (credentials.get("email") or "").strip()
    password = (credentials.get("password") or "").strip()
    garmin_token = credentials.get("garmin_token")

    if not email or not password:
        raise ValueError("Garmin credentials require both email and password")

    with tempfile.TemporaryDirectory() as tmpdir:
        token_dir = Path(tmpdir) / "tokens"
        token_dir.mkdir()

        # Check if we have the new garmin_tokens.json inside garmin_token dict
        has_new_token = False
        if garmin_token and isinstance(garmin_token, dict):
            if "garmin_tokens.json" in garmin_token:
                content = garmin_token["garmin_tokens.json"]
                (token_dir / "garmin_tokens.json").write_text(
                    json.dumps(content) if not isinstance(content, str) else content
                )
                has_new_token = True

        api = None
        if has_new_token:
            try:
                # Attempt to login using the saved token file
                api = Garmin()
                api.login(str(token_dir))
            except Exception:
                # If authentication fails or token is expired/invalid, clear api and fall back to password login
                api = None

        if api is None:
            # Fallback/First login: perform fresh credential login
            api = Garmin(email=email, password=password)
            try:
                api.login(str(token_dir))
            except GarminConnectTooManyRequestsError:
                raise RuntimeError(
                    "Garmin está limitando los intentos desde esta IP. Espera 15-30 minutos antes de reintentar."
                )
            except Exception as exc:
                msg = str(exc)
                if "429" in msg or "Too Many Requests" in msg:
                    raise RuntimeError(
                        "Garmin está limitando los intentos desde esta IP. Espera 15-30 minutos antes de reintentar."
                    )
                raise

        # Snapshot all JSON token files written by the library back into a dict
        updated_token = {
            f.name: json.loads(f.read_text())
            for f in token_dir.iterdir()
            if f.suffix == ".json"
        } or garmin_token

    return api, {**credentials, "garmin_token": updated_token}


def fetch_activities(api: Any, start: date, end: date) -> list[dict]:
    """
    Download all activities in the date range (cycling, running, swimming,
    strength, padel, surf, etc.).

    Returns a list of dicts with keys matching ActivityRecord columns
    (external_id, date, name, activity_type, moving_time_seconds, distance_meters,
    avg_power_watts, normalized_power_watts, avg_heart_rate, training_load, raw_data).
    """
    _require()
    try:
        raw_list = api.get_activities_by_date(start.isoformat(), end.isoformat()) or []
    except Exception:
        return []

    results: list[dict] = []
    for raw in raw_list:
        type_key = (raw.get("activityType") or {}).get("typeKey", "").lower()
        if not type_key:
            continue

        ext_id = str(raw.get("activityId") or "")
        if not ext_id:
            continue

        date_str = (raw.get("startTimeLocal") or raw.get("startTimeGMT") or "")[:10]
        if not date_str:
            continue

        try:
            act_date = date.fromisoformat(date_str)
        except ValueError:
            continue

        duration = raw.get("movingDuration") or raw.get("duration") or 0
        dist = raw.get("distance") or 0
        avg_hr = raw.get("averageHR") or 0
        avg_pw = raw.get("avgPower") or 0
        norm_pw = raw.get("normPower") or 0

        if_val = raw.get("intensityFactor")
        if_val = float(if_val) if if_val is not None else None

        tss_val = raw.get("trainingStressScore")
        tss_val = float(tss_val) if tss_val is not None else None

        ef_val = None
        if norm_pw and avg_hr and float(avg_hr) > 0:
            ef_val = round(float(norm_pw) / float(avg_hr), 4)

        kj = raw.get("kilojoules")
        if kj is not None:
            kj = float(kj)
        elif avg_pw and duration:
            kj = round(float(avg_pw) * float(duration) / 1000.0, 2)
        else:
            kj = None

        type_label_map = {
            "cycling": "Ciclismo", "road_biking": "Ruta", "gravel_cycling": "Gravel",
            "mountain_biking": "MTB", "indoor_cycling": "Indoor", "virtual_ride": "Virtual",
            "bike": "Ciclismo", "cycling_generic": "Ciclismo",
            "running": "Carrera", "trail_running": "Trail", "treadmill_running": "Cinta",
            "walking": "Caminar", "hiking": "Senderismo",
            "swimming": "Natacion", "lap_swimming": "Natacion", "open_water_swimming": "Aguas Abiertas",
            "strength_training": "Fuerza", "strength": "Fuerza",
            "surfing": "Surf", "stand_up_paddleboarding": "SUP",
            "padel": "Padel", "tennis": "Tenis",
            "cardio": "Cardio", "elliptical": "Elíptica", "stair_climbing": "Escaleras",
            "yoga": "Yoga", "pilates": "Pilates",
        }

        results.append({
            "external_id": ext_id,
            "date": act_date,
            "name": raw.get("activityName") or type_label_map.get(type_key, type_key.replace("_", " ").title()),
            "activity_type": type_key,
            "moving_time_seconds": int(duration) or None,
            "distance_meters": float(dist) or None,
            "avg_power_watts": float(avg_pw) or None,
            "normalized_power_watts": float(norm_pw) or None,
            "avg_heart_rate": float(avg_hr) or None,
            "training_load": tss_val,
            "intensity_factor": if_val,
            "efficiency_factor": ef_val,
            "kilojoules": kj,
            "raw_data": raw,
        })

    return results


def fetch_body_weight(api: Any, start: date, end: date) -> list[dict]:
    """
    Download body weight and body composition data day by day from Garmin Connect.
    Returns list of {date, weight_kg, muscle_mass_kg, water_percentage, bone_mass_kg, body_fat_percentage, visceral_fat, bmi}
    for days with valid weight data.
    """
    _require()
    results: list[dict] = []
    current = start
    while current <= end:
        try:
            raw = api.get_body_composition(current.isoformat()) or {}
            entries = raw.get("dateWeightList") or []
            for item in entries:
                item_date = (item.get("calendarDate") or "")[:10]
                weight_grams = item.get("weight")
                if item_date and weight_grams and weight_grams > 0:
                    muscle_g = item.get("muscleMass")
                    bone_g = item.get("boneMass")
                    
                    water_pct = item.get("bodyWater") or item.get("waterPercent") or item.get("percentWater")
                    fat_pct = item.get("bodyFat") or item.get("percentFat")
                    visc = item.get("visceralFat")
                    bmi_val = item.get("bmi") or item.get("bodyMassIndex")
                    
                    results.append({
                        "date": date.fromisoformat(item_date),
                        "weight_kg": round(weight_grams / 1000, 2),
                        "muscle_mass_kg": round(muscle_g / 1000, 2) if muscle_g else None,
                        "water_percentage": round(float(water_pct), 2) if water_pct is not None else None,
                        "bone_mass_kg": round(bone_g / 1000, 2) if bone_g else None,
                        "body_fat_percentage": round(float(fat_pct), 2) if fat_pct is not None else None,
                        "visceral_fat": round(float(visc), 1) if visc is not None else None,
                        "bmi": round(float(bmi_val), 2) if bmi_val is not None else None,
                    })
        except Exception:
            pass
        current += timedelta(days=1)
    return results


def fetch_scheduled_workouts(api: Any, days_ahead: int = 60) -> list[dict]:
    """
    Fetch upcoming scheduled workouts from Garmin Connect calendar.

    Uses the calendar-service API to retrieve planned workouts for the next
    days_ahead days. Returns an empty list if Garmin credentials are not
    configured or the endpoint is unavailable.

    Note: Garmin calendar API uses 0-indexed months (0=Jan, 11=Dec).
    """
    _require()

    today = date.today()
    end_date = today + timedelta(days=days_ahead)

    # Determine which (year, month) pairs fall in the range
    months_to_check: set[tuple[int, int]] = set()
    cursor = today.replace(day=1)
    while cursor <= end_date:
        months_to_check.add((cursor.year, cursor.month))
        if cursor.month == 12:
            cursor = cursor.replace(year=cursor.year + 1, month=1, day=1)
        else:
            cursor = cursor.replace(month=cursor.month + 1, day=1)

    results: list[dict] = []
    for year, month in sorted(months_to_check):
        try:
            # Garmin uses 0-indexed months in this endpoint
            raw = api.connectapi(f"calendar-service/year/{year}/month/{month - 1}")
            items = raw.get("calendarItems") or []
            for item in items:
                item_date_str = (item.get("date") or "")[:10]
                if not item_date_str:
                    continue
                try:
                    item_date = date.fromisoformat(item_date_str)
                except ValueError:
                    continue
                # Only upcoming workouts within the requested window
                if item_date < today or item_date > end_date:
                    continue
                item_type = (item.get("itemType") or "").lower()
                # Traemos TODO lo que esté planificado (ciclo, fuerza, movilidad...).
                # Solo descartamos elementos que claramente no son sesiones.
                if item_type in ("restday", "note", "goal", "event"):
                    continue

                # Resolve activity type (Garmin lo pone en sitios distintos según el tipo)
                activity_type = ""
                for key in ("activityType", "sportType", "workoutType", "activityTypeKey"):
                    at = item.get(key)
                    if isinstance(at, dict):
                        activity_type = (
                            at.get("typeKey") or at.get("typeId") or at.get("sportTypeKey") or ""
                        )
                    elif isinstance(at, str) and at:
                        activity_type = at
                    if activity_type:
                        break
                # Fallback por título para sesiones de fuerza sin tipo explícito
                if not activity_type:
                    title_low = (item.get("title") or item.get("workoutName") or "").lower()
                    if any(w in title_low for w in ("fuerza", "strength", "gym", "core", "movilidad")):
                        activity_type = "strength_training"

                duration = item.get("duration") or item.get("durationInSeconds")
                dist = item.get("distance") or 0

                # Si Garmin no manda el deporte, lo pedimos al detalle del workout
                wid_tmp = str(item.get("workoutId") or item.get("id") or "")
                if not activity_type and wid_tmp:
                    try:
                        wk = api.connectapi(f"/workout-service/workout/{wid_tmp}")
                        st = wk.get("sportType") or {}
                        if isinstance(st, dict):
                            activity_type = st.get("sportTypeKey") or st.get("typeKey") or ""
                        # Nombre real del workout si el item viene sin título
                        if not item.get("title") and wk.get("workoutName"):
                            item = {**item, "title": wk.get("workoutName")}
                    except Exception:
                        pass

                results.append({
                    "date": item_date,
                    "title": item.get("title") or item.get("workoutName") or "Entrenamiento",
                    "item_type": item_type,
                    "workout_id": str(item.get("workoutId") or item.get("id") or ""),
                    "activity_type": str(activity_type),
                    "duration_seconds": int(duration) if duration else None,
                    "distance_meters": float(dist) if dist else None,
                })
        except Exception:
            pass

    results.sort(key=lambda x: x["date"])

    # Dedup: Garmin sometimes returns the same scheduled workout multiple times
    # (e.g. once per month-boundary overflow, or with inconsistent IDs).
    # Primary key: (date, workout_id) when workout_id is non-empty.
    # Fallback key: (date, normalised_title) when workout_id is absent/empty,
    # which handles training-plan workouts where workoutId is null.
    seen_by_id: set[tuple] = set()
    seen_by_title: set[tuple] = set()
    deduped: list[dict] = []
    for r in results:
        wid = r["workout_id"]
        title_key = (r["date"], r["title"].lower().strip())
        if wid:
            id_key = (r["date"], wid)
            if id_key in seen_by_id or title_key in seen_by_title:
                continue
            seen_by_id.add(id_key)
        else:
            if title_key in seen_by_title:
                continue
        seen_by_title.add(title_key)
        deduped.append(r)

    return deduped


# ── Workout builder helpers ────────────────────────────────────────────────────

_CYCLING_SPORT = {"sportTypeId": 2, "sportTypeKey": "cycling", "displayOrder": 2}

_STEP_TYPES = {
    "warmup":   {"stepTypeId": 1, "stepTypeKey": "warmup",   "displayOrder": 1},
    "cooldown": {"stepTypeId": 2, "stepTypeKey": "cooldown", "displayOrder": 2},
    "interval": {"stepTypeId": 3, "stepTypeKey": "interval", "displayOrder": 3},
    "recovery": {"stepTypeId": 4, "stepTypeKey": "recovery", "displayOrder": 4},
    "rest":     {"stepTypeId": 5, "stepTypeKey": "rest",     "displayOrder": 5},
    "repeat":   {"stepTypeId": 6, "stepTypeKey": "repeat",   "displayOrder": 6},
}

_END_CONDITIONS = {
    "lap_button": {"conditionTypeId": 1, "conditionTypeKey": "lap.button",  "displayOrder": 1, "displayable": True},
    "time":       {"conditionTypeId": 2, "conditionTypeKey": "time",        "displayOrder": 2, "displayable": True},
    "distance":   {"conditionTypeId": 3, "conditionTypeKey": "distance",    "displayOrder": 3, "displayable": True},
    "iterations": {"conditionTypeId": 7, "conditionTypeKey": "iterations",  "displayOrder": 7, "displayable": False},
}

_TARGET_NO = {"workoutTargetTypeId": 1, "workoutTargetTypeKey": "no.target",  "displayOrder": 1}
_TARGET_PZ = {"workoutTargetTypeId": 2, "workoutTargetTypeKey": "power.zone", "displayOrder": 2}


def _strip_none(obj: Any) -> Any:
    """Recursively remove keys with None values from dicts (Garmin rejects null fields)."""
    if isinstance(obj, dict):
        return {k: _strip_none(v) for k, v in obj.items() if v is not None}
    if isinstance(obj, list):
        return [_strip_none(i) for i in obj]
    return obj


def _build_target(target: dict) -> tuple[dict, Any, Any, Any]:
    """Returns (targetType, targetValue, targetValueOne, targetValueTwo)."""
    t = target.get("type", "no_target")
    if t == "power_zone":
        return _TARGET_PZ, int(target.get("zone", 2)), None, None
    if t == "power_watts":
        return _TARGET_PZ, None, float(target.get("watts_low", 0)), float(target.get("watts_high", 0))
    return _TARGET_NO, None, None, None


def _build_step(step_type_key: str, step_order: int, phase: dict) -> dict:
    """Build a single ExecutableStepDTO dict."""
    dtype = phase.get("duration_type", "time")
    end_cond = _END_CONDITIONS.get(dtype, _END_CONDITIONS["time"])

    if dtype == "time":
        end_val = phase.get("duration_seconds") or 0
    elif dtype == "distance":
        end_val = phase.get("duration_meters") or 0
    else:
        end_val = None  # lap_button

    target = phase.get("target") or {"type": "no_target"}
    target_type, target_val, val_one, val_two = _build_target(target)

    step: dict = {
        "type": "ExecutableStepDTO",
        "stepOrder": step_order,
        "stepType": _STEP_TYPES[step_type_key],
        "endCondition": end_cond,
        "endConditionValue": end_val,
        "targetType": target_type,
    }
    if target_val is not None:
        step["targetValue"] = target_val
    if val_one is not None:
        step["targetValueOne"] = val_one
    if val_two is not None:
        step["targetValueTwo"] = val_two
    return step


def _build_repeat_step(step_order: int, block: dict) -> dict:
    """Build a RepeatGroupDTO containing interval + optional recovery."""
    reps = int(block.get("repetitions", 1))
    work = block["work"]
    recovery = block.get("recovery")

    inner_steps = [_build_step("interval", 1, work)]
    if recovery:
        inner_steps.append(_build_step("recovery", 2, recovery))

    return {
        "type": "RepeatGroupDTO",
        "stepOrder": step_order,
        "stepType": _STEP_TYPES["repeat"],
        "endCondition": _END_CONDITIONS["iterations"],
        "endConditionValue": float(reps),
        "numberOfIterations": reps,
        "workoutSteps": inner_steps,
    }


def _build_garmin_workout_payload(workout: dict) -> dict:
    """
    Convert our simplified workout dict into the Garmin Connect JSON payload.

    workout = {
        "name": str,
        "warmup": {                              # optional
            "duration_type": "time"|"distance"|"lap_button",
            "duration_seconds": int,
            "duration_meters": int,
            "target": {"type": "no_target"|"power_zone"|"power_watts", ...}
        },
        "intervals": [                           # one or more blocks
            {
                "repetitions": int,
                "work": { ...phase... },
                "recovery": { ...phase... }      # optional
            }
        ],
        "cooldown": { ...phase... }              # optional
    }
    """
    steps: list[dict] = []
    order = 1
    total_seconds = 0

    warmup = workout.get("warmup")
    if warmup:
        steps.append(_build_step("warmup", order, warmup))
        order += 1
        if warmup.get("duration_type") == "time":
            total_seconds += warmup.get("duration_seconds") or 0

    for block in workout.get("intervals") or []:
        reps = int(block.get("repetitions", 1))
        steps.append(_build_repeat_step(order, block))
        order += 1
        work = block.get("work") or {}
        if work.get("duration_type") == "time":
            total_seconds += reps * (work.get("duration_seconds") or 0)
        rec = block.get("recovery")
        if rec and rec.get("duration_type") == "time":
            total_seconds += reps * (rec.get("duration_seconds") or 0)

    cooldown = workout.get("cooldown")
    if cooldown:
        steps.append(_build_step("cooldown", order, cooldown))
        if cooldown.get("duration_type") == "time":
            total_seconds += cooldown.get("duration_seconds") or 0

    return _strip_none({
        "workoutName": workout["name"],
        "sportType": _CYCLING_SPORT,
        "estimatedDurationInSecs": total_seconds,
        "workoutSegments": [
            {
                "segmentOrder": 1,
                "sportType": _CYCLING_SPORT,
                "workoutSteps": steps,
            }
        ],
    })


# ── Workout CRUD on Garmin Connect ─────────────────────────────────────────────

def create_workout(api: Any, workout: dict) -> dict:
    """
    Upload a structured workout to Garmin Connect.

    Returns the created workout dict (includes workoutId from Garmin).
    """
    _require()
    payload = _build_garmin_workout_payload(workout)
    # api.connectapi() is GET-only; use api.client.post() for mutating calls.
    result = api.client.post("connectapi", "workout-service/workout", api=True, json=payload)
    if not result or not isinstance(result, dict):
        raise RuntimeError("Garmin Connect did not return a valid workout object after creation")
    return result


def get_workout(api: Any, workout_id: str) -> dict:
    """Fetch a Garmin workout by workoutId."""
    _require()
    result = api.connectapi(f"workout-service/workout/{workout_id}")
    if not result or not isinstance(result, dict):
        raise RuntimeError("Garmin Connect did not return a valid workout object")
    return result


def update_workout(api: Any, workout_id: str, workout: dict) -> dict:
    """Update a structured workout in Garmin Connect by workoutId."""
    _require()
    payload = _build_garmin_workout_payload(workout)
    payload["workoutId"] = int(workout_id)
    result = api.client.put("connectapi", f"workout-service/workout/{workout_id}", api=True, json=payload)
    if not result or not isinstance(result, dict):
        raise RuntimeError("Garmin Connect did not return a valid workout object after update")
    return result


def list_garmin_workouts(api: Any, start: int = 0, limit: int = 100) -> list[dict]:
    """
    List workouts created by this app in the user's Garmin Connect account.

    Returns a list of raw workout dicts from Garmin (each contains at least
    workoutId, workoutName, sportType, updateDate).

    Notes:
      - myWorkoutsOnly=true returns only workouts owned by the authenticated user
        (i.e. workouts created via this app).
      - sportType=cycling filters to cycling workouts only.
    """
    _require()
    try:
        result = api.connectapi(
            f"workout-service/workouts?start={start}&limit={limit}"
            "&sportType=cycling&myWorkoutsOnly=true&sharedWorkoutsOnly=false"
            "&orderBy=WORKOUT_NAME&orderSeq=ASC&includeAtp=false",
        )
        if isinstance(result, list):
            return result
        # Some library versions return {"workouts": [...]}
        if isinstance(result, dict):
            return result.get("workouts") or []
        return []
    except Exception:
        # Fallback: use the library convenience method (returns all workouts)
        try:
            return getattr(api, "get_workouts", lambda s, l: [])(start, limit) or []
        except Exception:
            return []


def delete_garmin_workout(api: Any, workout_id: str) -> None:
    """Delete a workout from Garmin Connect by its workoutId."""
    _require()
    # api.connectapi() is GET-only; use api.client.delete() for DELETE calls.
    api.client.delete("connectapi", f"workout-service/workout/{workout_id}", api=True)


def schedule_workout_to_calendar(api: Any, workout_id: str, scheduled_date: str) -> dict:
    """
    Schedule a Garmin workout to the calendar.

    scheduled_date must be an ISO date string ("YYYY-MM-DD").
    After scheduling the workout appears in the Garmin Connect calendar and
    syncs automatically to the paired device.

    Returns the schedule response dict from Garmin.
    """
    _require()
    # api.connectapi() is GET-only; use api.client.post() for POST calls.
    result = api.client.post(
        "connectapi",
        f"workout-service/schedule/{workout_id}",
        api=True,
        json={"date": scheduled_date},
    )
    return result if isinstance(result, dict) else {}


def unschedule_workout_from_calendar(
    api: Any, workout_id: str, scheduled_date: str
) -> None:
    """Quita un workout del calendario de Garmin (best-effort).

    Garmin no documenta esta operación de forma oficial; puede devolver 404 o
    no hacer nada según la versión de la cuenta. El llamador debe tratar los
    fallos como no fatales y ocultar la entrada en local.
    """
    _require()
    api.client.delete(
        "connectapi",
        f"workout-service/schedule/{workout_id}/{scheduled_date}",
        api=True,
    )


def fetch_sleep(api: Any, start: date, end: date) -> list[dict]:
    """
    Download sleep data day by day. Skips days with no data silently.
    Returns a list of dicts with keys matching SleepRecord columns.
    """
    _require()
    from datetime import datetime, timezone
    results: list[dict] = []
    current = start
    while current <= end:
        try:
            raw = api.get_sleep_data(current.isoformat()) or {}
            dto = raw.get("dailySleepDTO") or {}
            if dto.get("sleepTimeSeconds", 0) > 0:
                # Real sleep start time (UTC)
                start_ms = dto.get("sleepStartTimestampGMT")
                sleep_start_utc = (
                    datetime.fromtimestamp(start_ms / 1000.0, tz=timezone.utc)
                    if start_ms
                    else None
                )
                # Real sleep phase epochs — prefer sleepLevels, fall back to sleepMovement
                levels_raw = raw.get("sleepLevels") or raw.get("sleepMovement") or None

                results.append({
                    "date": current,
                    "total_sleep_seconds": dto.get("sleepTimeSeconds"),
                    "deep_sleep_seconds": dto.get("deepSleepSeconds"),
                    "rem_sleep_seconds": dto.get("remSleepSeconds"),
                    "light_sleep_seconds": dto.get("lightSleepSeconds"),
                    "awake_count": dto.get("awakeCount"),
                    "avg_spo2": dto.get("averageSpO2Value"),
                    "avg_heart_rate": dto.get("avgHeartRate"),
                    "avg_respiration": dto.get("averageRespirationValue"),
                    "sleep_score": (
                        (dto.get("sleepScores") or {}).get("overall", {}).get("value")
                    ),
                    "sleep_start_utc": sleep_start_utc,
                    "sleep_levels_raw": levels_raw,
                })
        except Exception:
            pass
        current += timedelta(days=1)
    return results
