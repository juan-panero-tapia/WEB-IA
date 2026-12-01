"""hrTSS — TSS estimado desde la frecuencia cardíaca.

Se usa cuando la actividad no tiene potenciómetro (sin potencia media ni normalizada).
Fórmula equivalente a la de TrainingPeaks:

    hrTSS = duración_h × (FC_media / LTHR)² × 100

El LTHR se toma, por orden, de:
1. `raw_data["lthr"]` (Intervals.icu/Garmin lo suelen traer)
2. `athlete_profiles.max_heart_rate` × 0,90 (estimación estándar)
Si no hay ninguno, no se calcula nada: mejor vacío que un número inventado.
"""

from __future__ import annotations

MIN_DURATION_S = 120      # menos de 2 min no es una sesión
MIN_AVG_HR = 60           # por debajo, el dato es ruido
MAX_INTENSITY = 1.40      # techo de cordura (140% del LTHR)
MIN_INTENSITY = 0.30


def estimate_lthr(raw: dict | None, max_hr: int | float | None) -> float | None:
    """Devuelve un LTHR razonable o None si no hay datos suficientes."""
    raw = raw or {}
    for key in ("lthr", "LTHR", "icu_lthr", "threshold_hr", "lthr_bpm"):
        value = raw.get(key)
        if value is None:
            continue
        try:
            lthr = float(value)
        except (TypeError, ValueError):
            continue
        if 100 <= lthr <= 220:
            return round(lthr, 1)

    # FC máxima: primero el perfil, luego la que trae la propia actividad
    candidates = [max_hr]
    for key in ("maxHR", "max_heart_rate", "maxHr", "max_hr"):
        candidates.append(raw.get(key))

    for candidate in candidates:
        if not candidate:
            continue
        try:
            mhr = float(candidate)
        except (TypeError, ValueError):
            continue
        if 100 <= mhr <= 230:
            return round(mhr * 0.9, 1)
    return None


def hr_tss(
    duration_seconds: int | float | None,
    avg_heart_rate: int | float | None,
    lthr: int | float | None,
) -> float | None:
    """hrTSS redondeado a 2 decimales, o None si faltan datos válidos."""
    if not duration_seconds or not avg_heart_rate or not lthr:
        return None
    try:
        duration = float(duration_seconds)
        hr = float(avg_heart_rate)
        threshold = float(lthr)
    except (TypeError, ValueError):
        return None

    if duration < MIN_DURATION_S or hr < MIN_AVG_HR or threshold <= 0:
        return None

    intensity = min(max(hr / threshold, MIN_INTENSITY), MAX_INTENSITY)
    hours = duration / 3600.0
    return round(hours * (intensity ** 2) * 100.0, 2)
