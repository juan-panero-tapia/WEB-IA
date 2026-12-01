"""
AI Chat service — core business logic.

Handles conversation flow, AI API calls, function calling,
rate limiting, and PDF report generation coordination.

Key resolution order for each chat request:
  1. User's own active AI key (from ai_provider_keys where user_id = user)
  2. Platform key granted to the user (ai_access_grants)
  3. Fallback: DEEPSEEK_API_KEY / DEEPSEEK_MODEL / DEEPSEEK_BASE_URL from .env
  4. If none → AiKeyNotConfiguredError (→ HTTP 402)
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from functools import partial

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.ai_chat import data_access, repository
from app.modules.ai_chat.pdf_generator import generate_ai_report
from app.modules.ai_chat.prompts import SYSTEM_PROMPT, TOOLS
from app.modules.ai_chat.schemas import ChatMessageOut, ChatResponse, WorkoutActionRequest
from app.modules.athletes.models import AthleteProfile
from app.modules.integrations import service as integrations_service
from app.modules.integrations.crypto import decrypt as fernet_decrypt
from app.modules.ai_settings import repository as ai_settings_repo
from app.shared.dates import local_today
from sqlalchemy import select

logger = logging.getLogger(__name__)

MAX_TOOL_ROUNDS = 6  # prevent infinite loops in tool calling

_PROVIDER_BASE_URLS: dict[str, str] = {
    "deepseek": "https://api.deepseek.com",
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "together": "https://api.together.xyz/v1",
}


def _build_workout_phase(*, minutes: int | None, watts: int | None, zone: int | None, default_zone: int | None = None) -> dict | None:
    if not minutes or minutes <= 0:
        return None
    target: dict
    if zone is not None:
        target = {"type": "power_zone", "zone": int(zone)}
    elif watts is not None:
        target = {"type": "power_watts", "watts_low": int(watts), "watts_high": int(watts)}
    elif default_zone is not None:
        target = {"type": "power_zone", "zone": int(default_zone)}
    else:
        target = {"type": "no_target"}
    return {
        "duration_type": "time",
        "duration_seconds": int(minutes) * 60,
        "target": target,
    }


async def _create_structured_workout_from_ai(db: AsyncSession, user_id: int, arguments: dict) -> dict:
    payload = WorkoutActionRequest.model_validate(arguments)
    profile = await db.scalar(select(AthleteProfile).where(AthleteProfile.user_id == user_id))

    requested_zones = any(
        z is not None for z in [
            payload.warmup_zone,
            payload.work_zone,
            payload.recovery_zone,
            payload.cooldown_zone,
        ]
    )
    if requested_zones and (not profile or not profile.ftp_watts):
        raise ValueError("El atleta no tiene FTP configurado. Define el FTP en Mi Perfil antes de crear entrenamientos por zonas.")

    workout = {
        "name": payload.title,
        "warmup": _build_workout_phase(
            minutes=payload.warmup_minutes,
            watts=payload.warmup_watts,
            zone=payload.warmup_zone,
        ),
        "intervals": [
            {
                "repetitions": payload.repetitions,
                "work": _build_workout_phase(
                    minutes=payload.work_minutes,
                    watts=payload.work_watts,
                    zone=payload.work_zone,
                ),
                "recovery": _build_workout_phase(
                    minutes=payload.recovery_minutes,
                    watts=payload.recovery_watts,
                    zone=payload.recovery_zone,
                    default_zone=1 if payload.recovery_minutes else None,
                ),
            }
        ],
        "cooldown": _build_workout_phase(
            minutes=payload.cooldown_minutes,
            watts=payload.cooldown_watts,
            zone=payload.cooldown_zone,
            default_zone=2 if payload.cooldown_minutes else None,
        ),
    }
    created = await integrations_service.create_garmin_workout(db, user_id, workout)
    scheduled = None
    if payload.date:
        scheduled = await integrations_service.schedule_garmin_workout_for_user(db, user_id, created["workout_id"], payload.date)

    summary = []
    if payload.warmup_minutes:
        summary.append(f"calentamiento {payload.warmup_minutes} min")
    summary.append(f"{payload.repetitions} x {payload.work_minutes} min")
    if payload.recovery_minutes:
        summary.append(f"recuperacion {payload.recovery_minutes} min")
    if payload.cooldown_minutes:
        summary.append(f"vuelta a la calma {payload.cooldown_minutes} min")

    return {
        "status": "success",
        "workout_id": created["workout_id"],
        "workout_name": created["name"],
        "scheduled_date": payload.date,
        "summary": ", ".join(summary),
        "scheduled": scheduled,
    }


# ── Key resolution ─────────────────────────────────────────────────────────────

async def _resolve_ai_config(db: AsyncSession, user_id: int) -> tuple[str, str, str]:
    """
    Return (api_key, model, base_url) for the given user.

    Priority:
      1. User's own active key
      2. Platform key granted to the user
      3. .env fallback (DEEPSEEK_API_KEY)
    """
    # 1. Own key
    key = await ai_settings_repo.get_active_own_key(db, user_id)
    if key:
        api_key = fernet_decrypt(key.encrypted_key)["api_key"]
        base_url = key.base_url or _PROVIDER_BASE_URLS.get(key.provider, settings.DEEPSEEK_BASE_URL)
        return api_key, key.model, base_url

    # 2. Granted platform key
    key = await ai_settings_repo.get_active_granted_key(db, user_id)
    if key:
        api_key = fernet_decrypt(key.encrypted_key)["api_key"]
        base_url = key.base_url or _PROVIDER_BASE_URLS.get(key.provider, settings.DEEPSEEK_BASE_URL)
        return api_key, key.model, base_url

    # 3. .env fallback
    if settings.DEEPSEEK_API_KEY:
        return settings.DEEPSEEK_API_KEY, settings.DEEPSEEK_MODEL, settings.DEEPSEEK_BASE_URL

    raise AiKeyNotConfiguredError()


# ── Helpers ────────────────────────────────────────────────────────────────────

async def _get_display_name(db: AsyncSession, user_id: int) -> str:
    profile = await db.scalar(
        select(AthleteProfile).where(AthleteProfile.user_id == user_id)
    )
    if profile:
        return f"{profile.first_name} {profile.last_name}".strip()
    return f"Usuario #{user_id}"


async def _call_ai_api(
    messages: list[dict],
    api_key: str,
    model: str,
    base_url: str,
    tools: list[dict] | None = None,
) -> dict:
    """Call any OpenAI-compatible AI API."""
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload: dict = {
        "model": model,
        "messages": messages,
        "temperature": 0.7,
        "max_tokens": 4096,
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"

    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{base_url}/v1/chat/completions" if not base_url.endswith("/v1") else f"{base_url}/chat/completions",
            headers=headers,
            json=payload,
        )
        response.raise_for_status()
        return response.json()


async def _execute_tool_call(
    db: AsyncSession,
    user_id: int,
    function_name: str,
    arguments: dict,
    collected_data: dict,
    session_id: int | None,
    athlete_name: str,
    allow_workout_creation: bool = True,
) -> str:
    """Execute a tool call and return the result as a JSON string."""
    try:
        if function_name == "create_structured_workout" and not allow_workout_creation:
            return json.dumps(
                {"error": "Tu rol no permite crear entrenamientos"}, ensure_ascii=False
            )
        if function_name == "get_athlete_profile":
            result = await data_access.get_athlete_profile(db, user_id)
            collected_data["profile"] = result

        elif function_name == "get_activities":
            result = await data_access.get_activities(
                db,
                user_id,
                days=arguments.get("days", 90),
                min_duration_hours=arguments.get("min_duration_hours"),
                activity_type=arguments.get("activity_type"),
                limit=arguments.get("limit", 50),
            )
            collected_data["activities"] = result

        elif function_name == "get_fitness_data":
            result = await data_access.get_fitness_data(
                db, user_id, days=arguments.get("days", 90)
            )
            collected_data["fitness_data"] = result

        elif function_name == "get_sleep_data":
            result = await data_access.get_sleep_data(
                db, user_id, days=arguments.get("days", 30)
            )
            collected_data["sleep_data"] = result

        elif function_name == "get_weight_history":
            result = await data_access.get_weight_history(
                db, user_id, days=arguments.get("days", 90)
            )
            collected_data["weight_history"] = result

        elif function_name == "get_wellness_data":
            result = await data_access.get_wellness_data(
                db, user_id, days=arguments.get("days", 30)
            )
            collected_data["wellness_data"] = result

        elif function_name == "get_stress_tests":
            result = await data_access.get_stress_tests(
                db, user_id, limit=arguments.get("limit", 10)
            )
            collected_data["stress_tests"] = result

        elif function_name == "generate_pdf_report":
            title = arguments.get("title", "Informe IA")
            description = arguments.get("description", "")
            sections = arguments.get("sections", [])

            loop = asyncio.get_event_loop()
            pdf_bytes = await loop.run_in_executor(
                None,
                partial(
                    generate_ai_report,
                    title,
                    description,
                    sections,
                    athlete_name,
                    collected_data,
                ),
            )

            now_str = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M")
            filename = f"informe_ia_{now_str}.pdf"

            report = await repository.create_report(
                db,
                user_id=user_id,
                session_id=session_id,
                title=title,
                description=description,
                filename=filename,
                pdf_data=pdf_bytes,
                ttl_days=settings.AI_REPORT_TTL_DAYS,
            )

            result = {
                "status": "success",
                "report_id": report.id,
                "filename": filename,
                "message": f"PDF generado correctamente: {filename}",
            }
            collected_data["_last_report_id"] = report.id
            collected_data["_last_report_filename"] = filename

        elif function_name == "create_structured_workout":
            result = await _create_structured_workout_from_ai(db, user_id, arguments)
            collected_data["_last_action_result"] = result
        else:
            result = {"error": f"Función desconocida: {function_name}"}

        return json.dumps(result, ensure_ascii=False, default=str)

    except Exception as e:
        logger.exception("Error executing tool call %s", function_name)
        return json.dumps({"error": str(e)})


async def _record_usage(
    db: AsyncSession,
    user_id: int,
    day,
    tokens_in: int,
    tokens_out: int,
    commit: bool = False,
) -> None:
    """Registra el consumo del usuario en la tabla diaria."""
    if tokens_in <= 0 and tokens_out <= 0:
        return
    await repository.add_daily_usage(
        db, user_id, day, tokens_in=tokens_in, tokens_out=tokens_out, requests=1
    )
    if commit:
        await db.commit()


async def chat(
    db: AsyncSession,
    user_id: int,
    message: str,
    session_id: int | None = None,
    target_user_id: int | None = None,
    is_admin: bool = False,
    role: str | None = None,
) -> ChatResponse:
    """Process a chat message and return the AI response.

    Args:
        db: Database session
        user_id: The authenticated user's ID
        message: User's message text
        session_id: Existing session ID (or None for new session)
        target_user_id: Admin/coach asignado: usuario sobre el que consultar
        is_admin: Whether the user is an admin
        role: Authenticated user's role (athlete, analyst, self_coached, coach, admin)
    """
    if role is None:
        role = "admin" if is_admin else "athlete"
    is_admin = role == "admin"

    profile = await db.scalar(
        select(AthleteProfile).where(AthleteProfile.user_id == user_id)
    )

    # El rol athlete solo puede usar la IA si el admin se la activa en su perfil.
    if role == "athlete" and not (profile and profile.ai_enabled):
        raise AiDisabledError()

    # Resolve which AI key/model to use for this user
    api_key, model, base_url = await _resolve_ai_config(db, user_id)

    daily_limit = (
        profile.ai_daily_token_limit
        if profile and profile.ai_daily_token_limit
        else settings.AI_DAILY_TOKEN_LIMIT
    )
    today = local_today()

    # Rate limiting por usuario y día (los admins no se bloquean)
    tokens_used = await repository.get_tokens_used_on(db, user_id, today)
    if not is_admin and tokens_used >= daily_limit:
        raise RateLimitExceeded(tokens_used, daily_limit)

    # Determine which user's data to query (el router ya validó el acceso)
    data_user_id = target_user_id or user_id

    # Get or create session
    if session_id:
        session = await repository.get_session(db, session_id)
        if not session or session.user_id != user_id:
            raise ValueError("Sesión no encontrada o no autorizada")
        if not session.is_active:
            # Reactivate
            session.is_active = True
    else:
        session = await repository.create_session(db, user_id, target_user_id)

    # Store user message
    await repository.add_message(db, session.id, "user", message)

    # Build conversation context
    history = await repository.get_session_messages(
        db, session.id, limit=settings.AI_MAX_CONTEXT_MESSAGES
    )

    # Get user summary for system prompt context
    user_summary = await data_access.get_user_summary(db, data_user_id)
    athlete_name = await _get_display_name(db, data_user_id)

    context_info = f"\n\n## Contexto del atleta actual\n{json.dumps(user_summary, ensure_ascii=False, indent=2)}"
    if target_user_id and target_user_id != user_id:
        context_info += f"\n\n**Nota**: El usuario está consultando datos del atleta {athlete_name} (ID: {target_user_id})."

    system_msg = {"role": "system", "content": SYSTEM_PROMPT + context_info}

    messages = [system_msg]
    for msg in history:
        messages.append({"role": msg.role, "content": msg.content})

    # Call AI API with tool calling loop
    collected_data: dict = {}
    total_tokens = 0
    tokens_in = 0
    tokens_out = 0
    report_id = None
    report_filename = None
    assistant_msg: dict = {}
    allow_workout_creation = role in ("admin", "self_coached", "coach")

    for _round in range(MAX_TOOL_ROUNDS):
        try:
            response = await _call_ai_api(messages, api_key, model, base_url, TOOLS)
        except httpx.HTTPStatusError as e:
            logger.error("AI API error: %s %s", e.response.status_code, e.response.text)
            await _record_usage(db, user_id, today, tokens_in, tokens_out, commit=True)
            raise ExternalAPIError(f"Error comunicando con el servicio de IA (HTTP {e.response.status_code})")
        except httpx.RequestError as e:
            logger.error("AI API connection error: %s", e)
            await _record_usage(db, user_id, today, tokens_in, tokens_out, commit=True)
            raise ExternalAPIError("No se pudo conectar con el servicio de IA")

        usage = response.get("usage", {})
        round_in = int(usage.get("prompt_tokens") or 0)
        round_out = int(usage.get("completion_tokens") or 0)
        if not round_in and not round_out:
            round_out = int(usage.get("total_tokens") or 0)
        tokens_in += round_in
        tokens_out += round_out
        total_tokens += round_in + round_out

        choice = response["choices"][0]
        assistant_msg = choice["message"]
        finish_reason = choice.get("finish_reason", "stop")

        # Check if the model wants to call tools
        tool_calls = assistant_msg.get("tool_calls")
        if tool_calls and finish_reason != "stop":
            # Add assistant message with tool_calls to context
            messages.append(assistant_msg)

            for tc in tool_calls:
                fn_name = tc["function"]["name"]
                try:
                    fn_args = json.loads(tc["function"]["arguments"])
                except json.JSONDecodeError:
                    fn_args = {}

                result_str = await _execute_tool_call(
                    db, data_user_id, fn_name, fn_args,
                    collected_data, session.id, athlete_name,
                    allow_workout_creation=allow_workout_creation,
                )

                messages.append({
                    "role": "tool",
                    "tool_call_id": tc["id"],
                    "content": result_str,
                })
        else:
            # Final response
            break

    # Extract final content
    final_content = assistant_msg.get("content") or "No se pudo generar una respuesta."

    # Check for generated report
    report_id = collected_data.get("_last_report_id")
    report_filename = collected_data.get("_last_report_filename")
    action_result = collected_data.get("_last_action_result")

    # Update token usage (DB, por usuario y día)
    await _record_usage(db, user_id, today, tokens_in, tokens_out)

    tokens_used_today = await repository.get_tokens_used_on(db, user_id, today)

    # Store assistant response
    assistant_db_msg = await repository.add_message(
        db,
        session.id,
        "assistant",
        final_content,
        tokens_used=total_tokens,
        report_id=report_id,
    )

    await db.commit()

    return ChatResponse(
        message=ChatMessageOut(
            id=assistant_db_msg.id,
            role="assistant",
            content=final_content,
            report_id=report_id,
            report_filename=report_filename,
            action_result=action_result,
            created_at=assistant_db_msg.created_at,
        ),
        session_id=session.id,
        tokens_used_today=tokens_used_today,
        daily_limit=daily_limit,
    )


# ── Exceptions ─────────────────────────────────────────────────────────────────

class AiKeyNotConfiguredError(Exception):
    """Raised when no AI key is available for the requesting user."""
    pass


class AiDisabledError(Exception):
    """Raised when an athlete does not have AI enabled by the admin."""
    pass


class RateLimitExceeded(Exception):
    def __init__(self, used: int, limit: int):
        self.used = used
        self.limit = limit
        super().__init__(f"Límite diario de tokens alcanzado ({used}/{limit})")


class ExternalAPIError(Exception):
    pass
