"""Recompute IF / TSS / EF / kJ for activities that have power streams but no metrics.

Useful for FIT-file imports done before the athlete had an FTP configured.

Usage (inside the backend container):
    python scripts/recompute_metrics.py --user 42
    python scripts/recompute_metrics.py --user 42 --ftp 250
    python scripts/recompute_metrics.py --user 42 --dry-run
"""
from __future__ import annotations

import argparse
import asyncio

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.modules.athletes.models import AthleteProfile
from app.modules.integrations.models import ActivityRecord, ActivityStream
from app.modules.integrations.service import _np_from_stream


def _numbers(values) -> list[float]:
    return [float(v) for v in (values or []) if isinstance(v, (int, float))]


def _fallback_ftp(raw: dict | None) -> float | None:
    if not raw:
        return None
    for key in ("icu_pm_ftp", "icu_rolling_ftp", "icu_ftp"):
        value = raw.get(key)
        if value:
            try:
                return float(value)
            except (TypeError, ValueError):
                continue
    return None


async def recompute(user_id: int, ftp_override: float | None, dry_run: bool) -> None:
    async with AsyncSessionLocal() as db:
        profile = await db.scalar(
            select(AthleteProfile).where(AthleteProfile.user_id == user_id)
        )
        ftp = ftp_override or (float(profile.ftp_watts) if profile and profile.ftp_watts else None)

        if not ftp:
            latest = await db.scalar(
                select(ActivityRecord)
                .where(
                    ActivityRecord.user_id == user_id,
                    ActivityRecord.source == "intervals_icu",
                    ActivityRecord.raw_data.isnot(None),
                )
                .order_by(ActivityRecord.date.desc())
                .limit(1)
            )
            ftp = _fallback_ftp((latest.raw_data if latest else None) or {})

        print(f"User {user_id}: FTP usado = {ftp or 'desconocido'}")
        if not ftp:
            print("Sin FTP: no se puede calcular IF/TSS. Abortando.")
            return

        result = await db.execute(
            select(ActivityRecord).where(
                ActivityRecord.user_id == user_id,
                ActivityRecord.training_load.is_(None),
            )
        )
        activities = list(result.scalars().all())
        print(f"Actividades sin TSS: {len(activities)}")

        updated = 0
        skipped_no_stream = 0
        skipped_no_power = 0

        for act in activities:
            stream = await db.scalar(
                select(ActivityStream).where(ActivityStream.activity_id == act.id)
            )
            if stream is None:
                skipped_no_stream += 1
                continue

            channels = stream.channels or {}
            power = _numbers(channels.get("watts"))
            hr = _numbers(channels.get("heartrate"))
            if not power:
                skipped_no_power += 1
                continue

            avg_power = sum(power) / len(power)
            np_value = _np_from_stream(power) or avg_power

            moving = act.moving_time_seconds
            if not moving:
                times = _numbers(channels.get("time"))
                if len(times) >= 2:
                    moving = int(times[-1] - times[0])
            if not moving:
                moving = int(len(power))

            intensity_factor = round(np_value / ftp, 4)
            training_load = round((moving / 3600.0) * (intensity_factor ** 2) * 100.0, 4)
            efficiency_factor = (
                round(np_value / (sum(hr) / len(hr)), 4) if hr and sum(hr) > 0 else None
            )
            kilojoules = round(avg_power * moving / 1000.0, 2)

            if dry_run:
                continue

            act.normalized_power_watts = act.normalized_power_watts or round(np_value, 2)
            act.intensity_factor = act.intensity_factor or intensity_factor
            act.training_load = training_load
            act.efficiency_factor = act.efficiency_factor or efficiency_factor
            act.kilojoules = act.kilojoules or kilojoules
            updated += 1

        if not dry_run and updated:
            await db.commit()

        print(
            f"Actualizadas: {updated} | sin stream: {skipped_no_stream} | sin potencia: {skipped_no_power}"
            + (" (dry-run, sin guardar)" if dry_run else "")
        )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--user", type=int, required=True)
    parser.add_argument("--ftp", type=float, default=None)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    asyncio.run(recompute(args.user, args.ftp, args.dry_run))


if __name__ == "__main__":
    main()
