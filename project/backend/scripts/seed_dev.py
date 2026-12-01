"""
Development seed script.

Creates a complete set of test users, athlete profiles, and permissions for
local development. ONLY for development — never run against production.

Usage (inside the backend container):
    python scripts/seed_dev.py

Usage (locally, with the dev DB running):
    POSTGRES_HOST=localhost python scripts/seed_dev.py

The script is idempotent: running it twice does not create duplicates.
"""

import asyncio
import os
import sys
from datetime import date, timedelta

# Allow running from the backend/ directory without installing the package
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select

from app.core.auth import hash_password
from app.core.database import AsyncSessionLocal
from app.modules.athletes.models import AthleteProfile, UserPermission
from app.modules.auth.models import User, UserRole
from app.modules.wellness.models import WellnessConfig, WeightEntry, WellnessEntry
from app.modules.stress_tests.models import StressTest, StressTestDataPoint

# ── Seed data ────────────────────────────────────────────────────────────────

ADMINS = [
    {"email": "admin@example.com", "password": "Admin1234!", "note": "primary dev admin"},
    {"email": "admin2@example.com", "password": "Admin1234!", "note": "secondary dev admin"},
]

ADMIN_PROFILES = [
    {
        "email": "admin@example.com",
        "first_name": "Admin",
        "last_name": "Principal",
        "birth_date": None,
        "phone": None,
        "bio": "Administrador principal de la plataforma.",
    },
    {
        "email": "admin2@example.com",
        "first_name": "Admin",
        "last_name": "Secundario",
        "birth_date": None,
        "phone": None,
        "bio": None,
    },
]

ATHLETES = [
    {"email": "prueba1@example.com", "password": "Prueba1234!", "note": "athlete 1"},
    {"email": "prueba2@example.com", "password": "Prueba1234!", "note": "athlete 2"},
    {"email": "prueba3@example.com", "password": "Prueba1234!", "note": "athlete 3"},
    {"email": "prueba4@example.com", "password": "Prueba1234!", "note": "athlete 4"},
    {"email": "prueba5@example.com", "password": "Prueba1234!", "note": "athlete 5"},
]

# Profiles mirror athletes 1–5: complete → partial → empty → free → free
ATHLETE_PROFILES = [
    {
        "email": "prueba1@example.com",
        "first_name": "Carlos",
        "last_name": "Prueba",
        "birth_date": date(1990, 6, 15),
        "phone": "+34 612 345 678",
        "bio": "Ciclista amateur con 5 años de experiencia. Especialidad en rutas de montaña.",
    },
    {
        "email": "prueba2@example.com",
        "first_name": "Ana",
        "last_name": "García",
        "birth_date": date(1995, 3, 22),
        "phone": "+34 623 456 789",
        "bio": None,
    },
    {
        "email": "prueba3@example.com",
        "first_name": "Marcos",
        "last_name": "López",
        "birth_date": None,
        "phone": None,
        "bio": None,
    },
    {
        "email": "prueba4@example.com",
        "first_name": "Laura",
        "last_name": "Martín",
        "birth_date": date(1988, 11, 8),
        "phone": None,
        "bio": None,
    },
    {
        "email": "prueba5@example.com",
        "first_name": "Diego",
        "last_name": "Sánchez",
        "birth_date": None,
        "phone": None,
        "bio": None,
    },
]

DEFAULT_FEATURES = {"academy": True, "training": False, "reports": False}

DEFAULT_WELLNESS_FIELDS = [
    {"key": "fatigue", "label": "Fatigue", "type": "scale", "min": 1, "max": 10, "order": 1, "is_active": True},
    {"key": "mood", "label": "Mood", "type": "scale", "min": 1, "max": 10, "order": 2, "is_active": True},
    {"key": "sleep_quality", "label": "Sleep Quality", "type": "scale", "min": 1, "max": 10, "order": 3, "is_active": True},
    {"key": "muscle_soreness", "label": "Muscle Soreness", "type": "scale", "min": 1, "max": 10, "order": 4, "is_active": True},
    {"key": "motivation", "label": "Motivation", "type": "scale", "min": 1, "max": 10, "order": 5, "is_active": True},
    {"key": "stress", "label": "Stress", "type": "scale", "min": 1, "max": 10, "order": 6, "is_active": True},
]

# ── Helpers ───────────────────────────────────────────────────────────────────


async def upsert_user(db, email: str, password: str, role: UserRole) -> tuple[User, bool]:
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user:
        return user, False
    user = User(email=email, hashed_password=hash_password(password), role=role)
    db.add(user)
    await db.flush()
    return user, True


async def upsert_profile(db, user: User, entry: dict) -> bool:
    result = await db.execute(
        select(AthleteProfile).where(AthleteProfile.user_id == user.id)
    )
    if result.scalar_one_or_none():
        return False
    profile = AthleteProfile(
        user_id=user.id,
        first_name=entry["first_name"],
        last_name=entry["last_name"],
        birth_date=entry.get("birth_date"),
        phone=entry.get("phone"),
        bio=entry.get("bio"),
    )
    db.add(profile)
    return True


async def upsert_permissions(db, user: User) -> bool:
    result = await db.execute(
        select(UserPermission).where(UserPermission.user_id == user.id)
    )
    if result.scalar_one_or_none():
        return False
    db.add(UserPermission(user_id=user.id, features=DEFAULT_FEATURES))
    return True


async def seed_wellness_config(db) -> None:
    result = await db.execute(select(WellnessConfig).limit(1))
    if result.scalar_one_or_none():
        print("  · wellness_config already exists")
        return
    db.add(WellnessConfig(fields=DEFAULT_WELLNESS_FIELDS))
    print("  ✓ wellness_config created with 6 default fields")


async def seed_weight_entries(db, user: User) -> None:
    today = date.today()
    for i in range(7):
        entry_date = today - timedelta(days=i)
        result = await db.execute(
            select(WeightEntry).where(WeightEntry.user_id == user.id, WeightEntry.date == entry_date)
        )
        if not result.scalar_one_or_none():
            db.add(
                WeightEntry(
                    user_id=user.id,
                    date=entry_date,
                    weight_kg=74.5 - i * 0.1,
                    source="garmin",
                    muscle_mass_kg=42.3 + i * 0.05,
                    water_percentage=54.2 - i * 0.08,
                    bone_mass_kg=3.1 + (i % 2) * 0.02,
                    body_fat_percentage=16.8 - i * 0.1,
                    visceral_fat=8.0,
                    bmi=23.4,
                )
            )


async def seed_wellness_entries(db, user: User) -> None:
    today = date.today()
    sample = [
        {"fatigue": 6, "mood": 7, "sleep_quality": 7, "muscle_soreness": 5, "motivation": 8, "stress": 4},
        {"fatigue": 5, "mood": 8, "sleep_quality": 8, "muscle_soreness": 3, "motivation": 9, "stress": 3},
        {"fatigue": 7, "mood": 6, "sleep_quality": 6, "muscle_soreness": 7, "motivation": 7, "stress": 6},
        {"fatigue": 4, "mood": 9, "sleep_quality": 9, "muscle_soreness": 2, "motivation": 9, "stress": 2},
        {"fatigue": 8, "mood": 5, "sleep_quality": 5, "muscle_soreness": 8, "motivation": 6, "stress": 7},
        {"fatigue": 6, "mood": 7, "sleep_quality": 7, "muscle_soreness": 4, "motivation": 8, "stress": 4},
        {"fatigue": 5, "mood": 8, "sleep_quality": 8, "muscle_soreness": 3, "motivation": 9, "stress": 3},
    ]
    for i, values in enumerate(sample):
        entry_date = today - timedelta(days=i)
        result = await db.execute(
            select(WellnessEntry).where(WellnessEntry.user_id == user.id, WellnessEntry.date == entry_date)
        )
        if not result.scalar_one_or_none():
            db.add(WellnessEntry(user_id=user.id, date=entry_date, values=values))


async def seed_stress_tests(db, user: User) -> None:
    result = await db.execute(select(StressTest).where(StressTest.user_id == user.id).limit(1))
    if result.scalar_one_or_none():
        print("  · stress tests already exist")
        return

    # ── Ramp test: power increases 25W every 3 min, 18 stages ─────────────────
    ramp = StressTest(
        user_id=user.id,
        name="Ramp Test — May 2026",
        test_type="ramp",
        date=date.today() - timedelta(days=5),
        notes="Indoor trainer, 8 min warm-up excluded. FTP estimate = max power * 0.75.",
        expected_values=[
            {"key": "ftp_estimate", "label": "FTP Estimate", "value": 315.0, "unit": "W"},
            {"key": "max_hr", "label": "Max Heart Rate", "value": 182.0, "unit": "bpm"},
            {"key": "vo2max", "label": "VO2max", "value": 62.0, "unit": "ml/kg/min"},
        ],
        column_meta={
            "power": {"label": "Power", "unit": "W"},
            "heart_rate": {"label": "Heart Rate", "unit": "bpm"},
            "cadence": {"label": "Cadence", "unit": "rpm"},
        },
        file_name="ramp_test_may2026.csv",
    )
    db.add(ramp)
    await db.flush()

    ramp_points = []
    for stage in range(18):
        base_power = 100 + stage * 25
        for s in range(0, 180, 15):
            elapsed = stage * 180 + s
            progress = elapsed / (18 * 180)
            power = base_power + (s / 180) * 25
            hr = int(90 + progress * 95 + (stage * 0.5))
            cadence = 88 + (stage % 3)
            ramp_points.append({
                "elapsed_seconds": float(elapsed),
                "values": {"power": round(power, 1), "heart_rate": hr, "cadence": cadence},
            })

    for i, p in enumerate(ramp_points):
        db.add(StressTestDataPoint(test_id=ramp.id, elapsed_seconds=p["elapsed_seconds"], values=p["values"], seq=i))

    # ── Step test: lactate steps ───────────────────────────────────────────────
    step = StressTest(
        user_id=user.id,
        name="Lactate Step Test — April 2026",
        test_type="step",
        date=date.today() - timedelta(days=35),
        notes="5 min steps, 1 min rest between. Blood lactate measured at end of each step.",
        expected_values=[
            {"key": "lt1_watts", "label": "LT1 (aerobic threshold)", "value": 220.0, "unit": "W"},
            {"key": "lt2_watts", "label": "LT2 (anaerobic threshold)", "value": 295.0, "unit": "W"},
        ],
        column_meta={
            "power": {"label": "Power", "unit": "W"},
            "heart_rate": {"label": "Heart Rate", "unit": "bpm"},
            "lactate": {"label": "Blood Lactate", "unit": "mmol/L"},
        },
        file_name="lactate_step_april2026.csv",
    )
    db.add(step)
    await db.flush()

    step_levels = [
        (150, 1.1), (175, 1.3), (200, 1.6), (225, 2.1),
        (250, 2.8), (275, 3.9), (300, 5.8), (325, 8.2),
    ]
    idx = 0
    for stage_i, (power, lactate) in enumerate(step_levels):
        for s in range(0, 300, 30):
            elapsed = stage_i * 360 + s
            hr = 100 + stage_i * 9 + int(s / 300 * 4)
            db.add(StressTestDataPoint(
                test_id=step.id,
                elapsed_seconds=float(elapsed),
                values={"power": float(power), "heart_rate": hr, "lactate": lactate},
                seq=idx,
            ))
            idx += 1

    print(f"  ✓ 2 stress tests seeded for {user.email}")


async def main() -> None:
    print("\n── Athletic Performance Platform · Dev Seed ──────────────────\n")

    async with AsyncSessionLocal() as db:
        created = skipped = 0

        print("Admins:")
        admin_profile_map = {p["email"]: p for p in ADMIN_PROFILES}
        for entry in ADMINS:
            user, is_new = await upsert_user(db, entry["email"], entry["password"], UserRole.admin)
            status = "created" if is_new else "already exists"
            print(f"  {'✓' if is_new else '·'} {entry['email']} ({entry['note']}) — {status}")
            created += is_new
            skipped += not is_new

            profile_entry = admin_profile_map.get(entry["email"])
            if profile_entry:
                profile_new = await upsert_profile(db, user, profile_entry)
                await upsert_permissions(db, user)
                if profile_new:
                    print(f"      profile: {profile_entry['first_name']} {profile_entry['last_name']}")

        print("\nAthletes:")
        profile_map = {p["email"]: p for p in ATHLETE_PROFILES}
        for entry in ATHLETES:
            user, is_new = await upsert_user(db, entry["email"], entry["password"], UserRole.athlete)
            status = "created" if is_new else "already exists"
            print(f"  {'✓' if is_new else '·'} {entry['email']} ({entry['note']}) — {status}")
            created += is_new
            skipped += not is_new

            # Profile
            profile_entry = profile_map.get(entry["email"])
            if profile_entry:
                profile_new = await upsert_profile(db, user, profile_entry)
                perm_new = await upsert_permissions(db, user)
                if profile_new:
                    print(
                        f"      profile: {profile_entry['first_name']} {profile_entry['last_name']}"
                    )

        # ── Recovery seed data ─────────────────────────────────────────
        print("\nRecovery:")
        await seed_wellness_config(db)

        # Seed weight + wellness for the first athlete (prueba1)
        result = await db.execute(select(User).where(User.email == "prueba1@example.com"))
        athlete1 = result.scalar_one_or_none()
        if athlete1:
            await seed_weight_entries(db, athlete1)
            await seed_wellness_entries(db, athlete1)
            print(f"  ✓ weight + wellness entries seeded for {athlete1.email}")

        # ── Stress tests ───────────────────────────────────────────────
        print("\nStress Tests:")
        if athlete1:
            await seed_stress_tests(db, athlete1)

        await db.commit()

    print(f"\nDone — {created} users created, {skipped} already existed.\n")
    print("Dev credentials:")
    print("  Admin   → admin@example.com   / Admin1234!")
    print("  Athlete → prueba1@example.com / Prueba1234!\n")


if __name__ == "__main__":
    asyncio.run(main())
