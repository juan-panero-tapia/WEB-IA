"""Normalización de la definición de un workout a una lista de pasos legible.

`garmin_workouts.raw_payload` puede contener dos formatos distintos:

1. El formato propio de esta app (``WorkoutIn``): ``{name, warmup, intervals[],
   cooldown}``. Es lo que guardamos al crear un workout desde el builder.
2. El formato canónico de Garmin Connect: ``workoutSegments[].workoutSteps[]``
   con ``stepType.stepTypeKey``, ``endCondition.conditionTypeKey``,
   ``targetType.workoutTargetTypeKey``, ``zoneNumber``, ``targetValueOne/Two``.

`parse_workout_steps` acepta ambos y devuelve siempre la misma lista de dicts
(kind, repetitions, duration_seconds, target_type, zone, watts_low,
watts_high, label). Si el payload no trae datos útiles devuelve ``[]`` sin
lanzar excepción: el frontend muestra "sin detalle".
"""
from __future__ import annotations

from typing import Any

# stepTypeKey de Garmin → kind normalizado
_KIND_MAP = {
    "warmup": "warmup",
    "cooldown": "cooldown",
    "interval": "interval",
    "recovery": "recovery",
    "rest": "recovery",
    "repeat": "interval",
    "other": "interval",
}

_KIND_LABEL = {
    "warmup": "Calentamiento",
    "interval": "Trabajo",
    "recovery": "Recuperación",
    "cooldown": "Enfriamiento",
}


def _fmt_duration(seconds: int | float | None) -> str:
    if not seconds:
        return ""
    total = int(seconds)
    minutes, secs = divmod(total, 60)
    if minutes >= 60:
        hours, minutes = divmod(minutes, 60)
        return f"{hours}h{minutes:02d}'"
    if secs:
        return f"{minutes}'{secs:02d}\""
    return f"{minutes}'"


def _target_label(
    target_type: str | None, zone: int | None, watts_low: float | None, watts_high: float | None
) -> str:
    if target_type == "power_zone" and zone:
        return f"Z{zone}"
    if target_type == "power_watts" and (watts_low or watts_high):
        if watts_low and watts_high:
            return f"{int(watts_low)}-{int(watts_high)} W"
        return f"{int(watts_low or watts_high or 0)} W"
    if target_type == "hr_zone" and zone:
        return f"FC Z{zone}"
    return ""


def _build_step(
    kind: str,
    repetitions: int,
    duration_seconds: int | None,
    target_type: str | None,
    zone: int | None,
    watts_low: float | None,
    watts_high: float | None,
) -> dict[str, Any]:
    pieces = []
    if repetitions > 1:
        pieces.append(f"{repetitions}×")
    pieces.append(_KIND_LABEL.get(kind, "Trabajo"))
    duration = _fmt_duration(duration_seconds)
    if duration:
        pieces.append(duration)
    target = _target_label(target_type, zone, watts_low, watts_high)
    if target:
        pieces.append(target)

    return {
        "kind": kind,
        "repetitions": repetitions,
        "duration_seconds": int(duration_seconds) if duration_seconds else None,
        "target_type": target_type or "no_target",
        "zone": zone,
        "watts_low": int(watts_low) if watts_low else None,
        "watts_high": int(watts_high) if watts_high else None,
        "label": " ".join(pieces),
    }


# ── Formato propio (WorkoutIn) ────────────────────────────────────────────────


def _phase_to_step(phase: dict | None, kind: str, repetitions: int = 1) -> dict | None:
    if not isinstance(phase, dict):
        return None
    target = phase.get("target") or {}
    target_type = target.get("type") or "no_target"
    return _build_step(
        kind=kind,
        repetitions=repetitions,
        duration_seconds=phase.get("duration_seconds"),
        target_type=target_type,
        zone=target.get("zone"),
        watts_low=target.get("watts_low"),
        watts_high=target.get("watts_high"),
    )


def _parse_local_shape(raw: dict) -> list[dict]:
    steps: list[dict] = []

    warmup = _phase_to_step(raw.get("warmup"), "warmup")
    if warmup:
        steps.append(warmup)

    for block in raw.get("intervals") or []:
        if not isinstance(block, dict):
            continue
        reps = int(block.get("repetitions") or 1)
        work = _phase_to_step(block.get("work"), "interval", reps)
        if work:
            steps.append(work)
        recovery = _phase_to_step(block.get("recovery"), "recovery", reps)
        if recovery:
            steps.append(recovery)

    cooldown = _phase_to_step(raw.get("cooldown"), "cooldown")
    if cooldown:
        steps.append(cooldown)

    return steps


# ── Formato canónico de Garmin ────────────────────────────────────────────────


def _key(obj: Any, field: str) -> str:
    if isinstance(obj, dict):
        value = obj.get(field)
        if isinstance(value, str):
            return value
    return ""


def _garmin_step_dict(step: dict, repetitions: int) -> dict:
    stype = _key(step.get("stepType"), "stepTypeKey").lower()
    kind = _KIND_MAP.get(stype, "interval")

    end_condition = step.get("endCondition") or {}
    condition = _key(end_condition, "conditionTypeKey").lower()
    duration_seconds = None
    if condition == "time" and step.get("endConditionValue"):
        try:
            duration_seconds = int(float(step["endConditionValue"]))
        except (TypeError, ValueError):
            duration_seconds = None

    target_type = _key(step.get("targetType"), "workoutTargetTypeKey").lower()
    zone = step.get("zoneNumber")
    watts_low = step.get("targetValueOne")
    watts_high = step.get("targetValueTwo")

    if target_type in ("power.zone", "power_zone"):
        target_type = "power_zone"
    elif target_type in ("power", "power_watts"):
        target_type = "power_watts"
    elif target_type in ("heart.rate.zone", "hr_zone"):
        target_type = "hr_zone"
    else:
        target_type = "no_target"
        zone = None

    effective_reps = repetitions if kind in ("interval", "recovery") else 1
    return _build_step(
        kind=kind,
        repetitions=effective_reps,
        duration_seconds=duration_seconds,
        target_type=target_type,
        zone=zone,
        watts_low=watts_low,
        watts_high=watts_high,
    )


def _flatten_garmin_steps(
    steps: list[dict], repetitions: int, out: list[dict]
) -> None:
    """Recorre los pasos de Garmin resolviendo bloques repetidos.

    Garmin representa un bloque repetido como un paso ``repeat`` con
    ``numberOfIterations`` seguido de los pasos del bloque y, en algunas
    respuestas, un segundo paso ``repeat`` de cierre. También se soporta la
    variante con los pasos anidados en ``workoutSteps``.
    """
    index = 0
    total = len(steps)
    while index < total:
        step = steps[index]
        if not isinstance(step, dict):
            index += 1
            continue

        stype = _key(step.get("stepType"), "stepTypeKey").lower()
        if stype == "repeat":
            reps = int(step.get("numberOfIterations") or 1)
            nested = step.get("workoutSteps")
            if isinstance(nested, list) and nested:
                _flatten_garmin_steps(nested, repetitions * reps, out)
                index += 1
                continue

            group: list[dict] = []
            cursor = index + 1
            while cursor < total:
                candidate = steps[cursor]
                if _key(candidate.get("stepType"), "stepTypeKey").lower() == "repeat":
                    break
                group.append(candidate)
                cursor += 1
            _flatten_garmin_steps(group, repetitions * reps, out)
            # Saltar el marcador de cierre si existe
            index = cursor + 1 if cursor < total else total
            continue

        out.append(_garmin_step_dict(step, repetitions))
        index += 1


def _parse_garmin_shape(raw: dict) -> list[dict]:
    steps: list[dict] = []
    segments = raw.get("workoutSegments")
    if isinstance(segments, list) and segments:
        for segment in segments:
            if not isinstance(segment, dict):
                continue
            segment_steps = segment.get("workoutSteps")
            if isinstance(segment_steps, list):
                _flatten_garmin_steps(segment_steps, 1, steps)
    else:
        workout_steps = raw.get("workoutSteps")
        if isinstance(workout_steps, list):
            _flatten_garmin_steps(workout_steps, 1, steps)
    return steps


# ── API pública ───────────────────────────────────────────────────────────────


def parse_workout_steps(raw: dict | None) -> list[dict]:
    """Devuelve los pasos normalizados de un workout. Nunca lanza excepción."""
    if not isinstance(raw, dict):
        return []
    try:
        if isinstance(raw.get("workoutSegments"), list) or isinstance(
            raw.get("workoutSteps"), list
        ):
            steps = _parse_garmin_shape(raw)
        else:
            steps = _parse_local_shape(raw)
        return [step for step in steps if step]
    except Exception:  # pragma: no cover - payloads de Garmin son heterogéneos
        return []


def estimate_duration_seconds(steps: list[dict]) -> int | None:
    """Duración estimada sumando trabajo + recuperaciones (tiempos conocidos)."""
    total = 0
    for step in steps:
        duration = step.get("duration_seconds")
        if duration:
            total += int(duration) * int(step.get("repetitions") or 1)
    return total or None
