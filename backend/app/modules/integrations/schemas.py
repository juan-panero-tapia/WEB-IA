from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


# ── Credentials ────────────────────────────────────────────────────────────────

class GarminCredentialIn(BaseModel):
    email: str = Field(min_length=1)
    password: str = Field(min_length=1)


class GarminMfaIn(BaseModel):
    """Body for completing a Garmin MFA (two-factor) login."""
    session_id: str = Field(min_length=1)
    code: str = Field(min_length=1)


class IntervalsCredentialIn(BaseModel):
    athlete_id: str = Field(min_length=1)
    api_key: str = Field(min_length=1)


class InstagramCredentialIn(BaseModel):
    email: str = Field(min_length=1)
    password: str | None = None
    session_data: dict | None = None


class InstagramSessionIn(BaseModel):
    email: str = Field(min_length=1)
    session_data: dict


class CredentialStatus(BaseModel):
    service: str
    is_configured: bool
    verification_status: str  # unchecked | ok | error
    verification_message: str | None
    last_verified_at: datetime | None

    model_config = {"from_attributes": True}


# ── Sync config ────────────────────────────────────────────────────────────────

class SyncConfigOut(BaseModel):
    user_id: int
    max_syncs_per_hour: int
    cooldown_seconds: int
    intervals_sync_from: date | None
    garmin_sync_from: date | None
    last_intervals_sync_at: datetime | None
    last_garmin_sync_at: datetime | None

    model_config = {"from_attributes": True}


class SyncConfigUpdate(BaseModel):
    max_syncs_per_hour: int | None = Field(default=None, ge=1, le=60)
    cooldown_seconds: int | None = Field(default=None, ge=0, le=86400)
    intervals_sync_from: date | None = None
    garmin_sync_from: date | None = None


# ── Sync jobs ──────────────────────────────────────────────────────────────────

class SyncJobOut(BaseModel):
    id: int
    user_id: int
    triggered_by: int | None
    service: str | None
    status: str
    started_at: datetime | None
    completed_at: datetime | None
    records_synced: int
    error_message: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class TriggerSyncIn(BaseModel):
    services: list[Literal["garmin", "intervals_icu", "garmin_file"]] | None = None
    lookback_days: int | None = Field(default=None, ge=1, le=365)


# ── Activity records ───────────────────────────────────────────────────────────

class ActivityOut(BaseModel):
    id: int
    source: str
    sources: list[str] | None = None
    external_id: str
    date: date
    name: str | None
    activity_type: str | None
    moving_time_seconds: int | None
    distance_meters: float | None
    avg_power_watts: float | None
    normalized_power_watts: float | None
    avg_heart_rate: float | None
    training_load: float | None
    intensity_factor: float | None
    efficiency_factor: float | None
    kilojoules: float | None
    synced_at: datetime

    model_config = {"from_attributes": True}


class ActivityDetailOut(ActivityOut):
    source_external_ids: dict | None = None
    raw_data: dict | None = None


class ActivityListResponse(BaseModel):
    data: list[ActivityOut]
    meta: dict


# ── Wellness records ───────────────────────────────────────────────────────────

class WellnessOut(BaseModel):
    date: date
    source: str
    ctl: float | None
    atl: float | None
    tsb: float | None
    hrv: float | None
    resting_hr: int | None
    synced_at: datetime

    model_config = {"from_attributes": True}


# ── Sleep records ──────────────────────────────────────────────────────────────

class SleepOut(BaseModel):
    date: date
    total_sleep_seconds: int | None
    deep_sleep_seconds: int | None
    rem_sleep_seconds: int | None
    light_sleep_seconds: int | None
    awake_count: int | None
    avg_spo2: float | None
    avg_heart_rate: int | None
    avg_respiration: float | None
    sleep_score: int | None
    synced_at: datetime

    model_config = {"from_attributes": True}


# ── Garmin workout builder ─────────────────────────────────────────────────────

class WorkoutTargetIn(BaseModel):
    """Target intensity for a workout step.

    type: "no_target" | "power_zone" | "power_watts"

    power_zone:  zone is a Garmin power zone 1–7.
    power_watts: watts_low / watts_high define an absolute watt range.
    """
    type: Literal["no_target", "power_zone", "power_watts"] = "no_target"
    zone: int | None = Field(default=None, ge=1, le=7)
    watts_low: int | None = Field(default=None, ge=0, le=3000)
    watts_high: int | None = Field(default=None, ge=0, le=3000)


class WorkoutPhaseIn(BaseModel):
    """A single timed/distance phase (warmup, interval, recovery, cooldown)."""
    duration_type: Literal["time", "distance", "lap_button"] = "time"
    duration_seconds: int | None = Field(default=None, ge=1, le=86400)
    duration_meters: int | None = Field(default=None, ge=1, le=200000)
    target: WorkoutTargetIn = Field(default_factory=WorkoutTargetIn)


class IntervalBlockIn(BaseModel):
    """A repeated block: N × (work + optional recovery)."""
    repetitions: int = Field(default=1, ge=1, le=100)
    work: WorkoutPhaseIn
    recovery: WorkoutPhaseIn | None = None


class WorkoutIn(BaseModel):
    """Full workout definition to be uploaded to Garmin Connect."""
    name: str = Field(min_length=1, max_length=80)
    warmup: WorkoutPhaseIn | None = None
    intervals: list[IntervalBlockIn] = Field(min_length=1)
    cooldown: WorkoutPhaseIn | None = None


class ScheduleWorkoutIn(BaseModel):
    """Schedule a Garmin workout to the calendar on a specific date."""
    workout_id: str = Field(min_length=1)
    date: date


class GarminWorkoutOut(BaseModel):
    """Simplified view of a Garmin Connect workout."""
    workout_id: str
    name: str
    sport_type: str
    estimated_duration_seconds: int | None
    owner_id: int | None
    raw_payload: dict | None = None
    raw: dict | None = None


# ── Calendario único: TSS planificado, detalle y previsión ─────────────────────

class PlannedTssIn(BaseModel):
    """TSS objetivo de un entrenamiento programado (null para borrarlo)."""
    planned_tss: float | None = Field(default=None, ge=0, le=2000)
    # Nombre opcional: solo se usa si el workout no está en la tabla local
    # (p. ej. workouts de planes de Garmin).
    name: str | None = Field(default=None, max_length=200)


class MoveScheduledWorkoutIn(BaseModel):
    """Mover un entrenamiento programado a otra fecha."""
    workout_id: str = Field(min_length=1)
    from_date: date
    to_date: date


class UnscheduledWorkoutIn(BaseModel):
    """Cuerpo opcional para borrar un entrenamiento del calendario."""
    date: date


class WorkoutStepOut(BaseModel):
    kind: Literal["warmup", "interval", "recovery", "cooldown"]
    repetitions: int
    duration_seconds: int | None = None
    target_type: str = "no_target"
    zone: int | None = None
    watts_low: int | None = None
    watts_high: int | None = None
    label: str


class WorkoutDetailOut(BaseModel):
    workout_id: str
    name: str
    sport_type: str
    estimated_duration_seconds: int | None = None
    planned_tss: float | None = None
    steps: list[WorkoutStepOut] = []
    steps_available: bool = False


class ForecastRowOut(BaseModel):
    date: date
    planned_tss: float
    actual_tss: float
    ctl: float
    atl: float
    tsb: float
