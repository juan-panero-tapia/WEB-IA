"""Durabilidad: evolución del EF (Pw:HR) por bloques dentro de una actividad."""

from __future__ import annotations

import math
import statistics

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.integrations.models import ActivityRecord, ActivityStream

from .schemas import ActivityOption, DurabilityBlock, DurabilityResponse


def _clean(values) -> list[float]:
    out: list[float] = []
    last = 0.0
    for v in values or []:
        if v is None:
            out.append(last)
            continue
        try:
            last = float(v)
        except (TypeError, ValueError):
            last = last
        out.append(last)
    return out


def _np(power: list[float], window: int) -> float:
    if not power:
        return 0.0
    window = max(1, window)
    if len(power) <= window:
        return sum(power) / len(power)
    acc = 0.0
    count = 0
    current = sum(power[:window])
    acc += (current / window) ** 4
    count += 1
    for i in range(window, len(power)):
        current += power[i] - power[i - window]
        acc += (current / window) ** 4
        count += 1
    return (acc / count) ** 0.25


async def list_activities(db: AsyncSession, user_id: int, limit: int = 30) -> list[ActivityOption]:
    stmt = (
        select(ActivityRecord, ActivityStream)
        .join(ActivityStream, ActivityStream.activity_id == ActivityRecord.id)
        .where(ActivityRecord.user_id == user_id)
        .where(ActivityStream.channels.has_key("watts"))
        .order_by(ActivityRecord.date.desc(), ActivityRecord.id.desc())
        .limit(limit)
    )
    rows = (await db.execute(stmt)).all()
    return [
        ActivityOption(
            id=activity.id,
            date=str(activity.date),
            name=activity.name,
            activity_type=activity.activity_type,
            duration_min=round((activity.moving_time_seconds or 0) / 60.0, 1),
        )
        for activity, _ in rows
    ]


async def analyze(
    db: AsyncSession,
    user_id: int,
    activity_id: int,
    block_seconds: int,
    warmup_s: int,
    cooldown_s: int,
    split_s: float | None = None,
    window_a=None,
    window_b=None,
) -> DurabilityResponse:
    stmt = (
        select(ActivityRecord, ActivityStream)
        .join(ActivityStream, ActivityStream.activity_id == ActivityRecord.id)
        .where(ActivityRecord.id == activity_id)
        .where(ActivityRecord.user_id == user_id)
    )
    row = (await db.execute(stmt)).first()
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Actividad no encontrada")

    activity, stream = row
    channels = stream.channels or {}
    watts = _clean(channels.get("watts") or channels.get("power"))
    hr = _clean(channels.get("heartrate") or channels.get("heart_rate"))
    times = channels.get("time") or []

    if not watts or not hr:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "La actividad no tiene potencia y FC suficientes")

    n = min(len(watts), len(hr))
    watts, hr = watts[:n], hr[:n]

    # Frecuencia de muestreo
    rate = 1.0
    if len(times) > 2:
        diffs = [b - a for a, b in zip(times, times[1:]) if a is not None and b is not None and b > a]
        if diffs:
            rate = statistics.median(diffs)
    rate = max(0.2, min(10.0, rate))

    start = int(warmup_s / rate)
    end = n - int(cooldown_s / rate)
    if end - start < block_seconds / rate * 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "La actividad es demasiado corta para esos bloques y recortes")

    block_n = max(1, int(block_seconds / rate))
    window_np = max(1, int(30 / rate))

    blocks: list[DurabilityBlock] = []
    first_ef: float | None = None
    for i in range(start, end - block_n + 1, block_n):
        seg_w = watts[i : i + block_n]
        seg_hr = hr[i : i + block_n]
        avg_hr = sum(seg_hr) / len(seg_hr)
        if avg_hr <= 0:
            continue
        power = sum(seg_w) / len(seg_w)
        npower = _np(seg_w, window_np)
        ef = npower / avg_hr
        if first_ef is None:
            first_ef = ef
        decoupling = (first_ef - ef) / first_ef * 100 if first_ef else 0.0
        blocks.append(
            DurabilityBlock(
                start_s=round(i * rate, 1),
                end_s=round((i + block_n) * rate, 1),
                power_w=round(power, 1),
                np_w=round(npower, 1),
                hr_bpm=round(avg_hr, 1),
                ef=round(ef, 3),
                decoupling_pct=round(decoupling, 2),
            )
        )

    if len(blocks) < 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No hay bloques suficientes para analizar")

    total_w = watts[start:end]
    total_hr = hr[start:end]
    overall_ef = _np(total_w, window_np) / (sum(total_hr) / len(total_hr))

    analysis_start_s = start * rate
    analysis_end_s = end * rate

    def _metrics(lo_s: float, hi_s: float):
        i0 = max(start, int(lo_s / rate))
        i1 = min(end, int(hi_s / rate))
        if i1 - i0 < 120 / rate:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Cada ventana debe durar al menos 2 minutos")
        seg_w = watts[i0:i1]
        seg_hr = hr[i0:i1]
        mean_hr = sum(seg_hr) / len(seg_hr)
        if mean_hr <= 0:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ventana sin datos de FC")
        npower = _np(seg_w, window_np)
        return {
            "start_s": round(i0 * rate, 1),
            "end_s": round(i1 * rate, 1),
            "np_w": round(npower, 1),
            "hr_bpm": round(mean_hr, 1),
            "ef": round(npower / mean_hr, 3),
        }

    if window_a and window_b:
        a = _metrics(window_a.start_s, window_a.end_s)
        b = _metrics(window_b.start_s, window_b.end_s)
    elif split_s is not None:
        split = max(analysis_start_s + 120, min(analysis_end_s - 120, float(split_s)))
        a = _metrics(analysis_start_s, split)
        b = _metrics(split, analysis_end_s)
    else:
        middle = (analysis_start_s + analysis_end_s) / 2
        a = _metrics(analysis_start_s, middle)
        b = _metrics(middle, analysis_end_s)

    comparison = {
        "a_start_s": a["start_s"],
        "a_end_s": a["end_s"],
        "b_start_s": b["start_s"],
        "b_end_s": b["end_s"],
        "a_ef": a["ef"],
        "b_ef": b["ef"],
        "a_np_w": a["np_w"],
        "a_hr_bpm": a["hr_bpm"],
        "b_np_w": b["np_w"],
        "b_hr_bpm": b["hr_bpm"],
        "decoupling_pct": round((a["ef"] - b["ef"]) / a["ef"] * 100, 2) if a["ef"] else 0.0,
    }
    overall_dec = comparison["decoupling_pct"]

    if overall_dec <= 5:
        verdict = "Durable: el EF se mantiene dentro del 5 %."
    elif overall_dec <= 8:
        verdict = "Deriva moderada: entre el 5 y el 8 %. Revisa calor, hidratación y ritmo."
    else:
        verdict = "Deriva alta: más del 8 %. La parte final se paga; ajusta intensidad o condiciones."

    warnings: list[str] = []
    variability = (_np(total_w, window_np) / (sum(total_w) / len(total_w))) if total_w else 1.0
    if variability > 1.15:
        warnings.append("Sesión muy variable (surges): el EF por bloques es menos fiable que en carga constante.")
    if block_seconds < 600:
        warnings.append("Bloques de menos de 10 min: la FC tiene retraso y el dato es ruidoso.")
    if len(blocks) < 3:
        warnings.append("Pocos bloques: interpreta la tendencia con cautela.")

    return DurabilityResponse(
        activity_id=activity_id,
        name=activity.name,
        date=str(activity.date),
        duration_s=round(n * rate, 1),
        block_seconds=block_seconds,
        blocks=blocks,
        overall_ef=round(overall_ef, 3),
        overall_decoupling_pct=round(overall_dec, 2),
        verdict=verdict,
        warnings=warnings,
        comparison=comparison,
    )
