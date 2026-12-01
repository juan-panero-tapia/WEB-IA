from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.modules.academy.router import router as academy_router
from app.modules.ai_chat.router import router as ai_chat_router
from app.modules.ai_settings.router import router as ai_settings_router
from app.modules.analysis.router import router as analysis_router
from app.modules.athlete_documents.router import router as athlete_documents_router
from app.modules.athletes.router import router as athletes_router
from app.modules.auth.router import router as auth_router
from app.modules.coaches.router import router as coaches_router
from app.modules.critical_power.router import router as critical_power_router
from app.modules.durability.router import router as durability_router
from app.modules.dynamics.router import router as dynamics_router
from app.modules.form.router import router as form_router
from app.modules.integrations.router import router as integrations_router
from app.modules.race_sim.router import router as race_sim_router
from app.modules.reports.router import router as reports_router
from app.modules.sleep.router import router as sleep_router
from app.modules.social.router import router as social_router
from app.modules.measurements.router import router as measurements_router
from app.modules.notifications.router import router as notifications_router
from app.modules.preferences.router import router as preferences_router
from app.modules.stress_tests.router import router as stress_tests_router
from app.modules.training.router import router as training_router
from app.modules.trainingpeaks.router import router as trainingpeaks_router
from app.modules.wellness.router import router as wellness_router
from app.modules.workout_templates.router import router as workout_templates_router

app = FastAPI(
    title="Athletic Performance Platform",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(academy_router, prefix="/api/v1")
app.include_router(ai_chat_router, prefix="/api/v1")
app.include_router(ai_settings_router, prefix="/api/v1")
app.include_router(analysis_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(coaches_router, prefix="/api/v1")
app.include_router(critical_power_router, prefix="/api/v1")
app.include_router(durability_router, prefix="/api/v1")
app.include_router(athletes_router, prefix="/api/v1")
app.include_router(athlete_documents_router, prefix="/api/v1")
app.include_router(integrations_router, prefix="/api/v1")
app.include_router(dynamics_router, prefix="/api/v1")
app.include_router(form_router, prefix="/api/v1")
app.include_router(sleep_router, prefix="/api/v1")
app.include_router(social_router, prefix="/api/v1")
app.include_router(wellness_router, prefix="/api/v1")
app.include_router(race_sim_router, prefix="/api/v1")
app.include_router(reports_router, prefix="/api/v1")
app.include_router(measurements_router, prefix="/api/v1")
app.include_router(notifications_router, prefix="/api/v1")
app.include_router(preferences_router, prefix="/api/v1")
app.include_router(stress_tests_router, prefix="/api/v1")
app.include_router(training_router, prefix="/api/v1")
app.include_router(workout_templates_router, prefix="/api/v1")
app.include_router(trainingpeaks_router, prefix="/api/v1")


@app.get("/api/v1/health")
async def health():
    return {"status": "ok"}


@app.on_event("startup")
async def backfill_activities():
    from app.core.database import AsyncSessionLocal
    from app.modules.athletes.models import AthleteProfile
    from app.shared.hr_tss import estimate_lthr, hr_tss
    from app.modules.integrations.models import ActivityRecord
    from sqlalchemy import select
    
    async with AsyncSessionLocal() as db:
        try:
            # Query activities that have raw data but are missing intensity, TSS, or kJ
            result = await db.execute(
                select(ActivityRecord).where(
                    (ActivityRecord.raw_data.isnot(None)) & 
                    ((ActivityRecord.intensity_factor.is_(None)) | 
                     (ActivityRecord.training_load.is_(None)) |
                     (ActivityRecord.kilojoules.is_(None)))
                )
            )
            activities = result.scalars().all()
            if not activities:
                return
            
            _profiles = await db.execute(select(AthleteProfile.user_id, AthleteProfile.max_heart_rate))
            _max_hr_by_user = {uid: mhr for uid, mhr in _profiles.all()}

            print(f"Startup: Backfilling {len(activities)} activities...")
            updated_count = 0
            for act in activities:
                raw = act.raw_data or {}
                source = act.source
                changed = False
                
                # intensity factor
                if not act.intensity_factor:
                    raw_if = None
                    if source == "intervals_icu":
                        raw_if = raw.get("icu_intensity_factor") or raw.get("intensity_factor")
                    elif source == "garmin":
                        raw_if = raw.get("intensityFactor")
                    
                    if raw_if is not None:
                        act.intensity_factor = round(float(raw_if), 4)
                        changed = True
                
                # training load (TSS)
                if not act.training_load:
                    raw_tss = None
                    if source == "intervals_icu":
                        raw_tss = raw.get("icu_training_load")
                    elif source == "garmin":
                        raw_tss = raw.get("trainingStressScore")
                        
                    if raw_tss is not None:
                        act.training_load = round(float(raw_tss), 4)
                        changed = True
                    elif act.avg_heart_rate and act.moving_time_seconds:
                        # Sin potenciómetro: hrTSS desde la frecuencia cardíaca
                        _lthr = estimate_lthr(raw, _max_hr_by_user.get(act.user_id))
                        _hr_tss = hr_tss(act.moving_time_seconds, act.avg_heart_rate, _lthr)
                        if _hr_tss is not None:
                            act.training_load = _hr_tss
                            _raw = dict(raw)
                            _raw["tss_source"] = "hr"
                            _raw["hr_tss_lthr"] = _lthr
                            act.raw_data = _raw
                            changed = True
                        
                # kilojoules
                if not act.kilojoules:
                    raw_kj = None
                    if source == "intervals_icu":
                        kj_raw = raw.get("icu_joules")
                        raw_kj = float(kj_raw) / 1000 if kj_raw else None
                    elif source == "garmin":
                        raw_kj = raw.get("kilojoules")
                        if raw_kj is None and raw.get("avgPower") and (raw.get("movingDuration") or raw.get("duration")):
                            avg_p = float(raw.get("avgPower"))
                            dur = float(raw.get("movingDuration") or raw.get("duration"))
                            raw_kj = round(avg_p * dur / 1000.0, 2)
                            
                    if raw_kj is not None:
                        act.kilojoules = round(float(raw_kj), 2)
                        changed = True
                
                # efficiency factor
                if not act.efficiency_factor:
                    raw_ef = None
                    if source == "intervals_icu":
                        raw_ef = raw.get("efficiency_factor") or raw.get("icu_efficiency_factor")
                    
                    if raw_ef is None and act.normalized_power_watts and act.avg_heart_rate and act.avg_heart_rate > 0:
                        raw_ef = float(act.normalized_power_watts) / float(act.avg_heart_rate)
                        
                    if raw_ef is not None:
                        act.efficiency_factor = round(float(raw_ef), 4)
                        changed = True
                
                if changed:
                    db.add(act)
                    updated_count += 1
            
            if updated_count > 0:
                await db.commit()
                print(f"Startup: Successfully backfilled {updated_count} activities with metrics.")
        except Exception as e:
            print(f"Startup: Error during activity backfill: {e}")
