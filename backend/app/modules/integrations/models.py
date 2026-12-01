from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class IntegrationCredential(Base):
    """Encrypted credentials per user per service. Secrets never leave the server."""

    __tablename__ = "integration_credentials"
    __table_args__ = (UniqueConstraint("user_id", "service"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    service: Mapped[str] = mapped_column(String(50), nullable=False)  # garmin | intervals_icu
    encrypted_data: Mapped[str] = mapped_column(Text, nullable=False)
    is_configured: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    verification_status: Mapped[str] = mapped_column(
        String(20), default="unchecked", nullable=False
    )  # unchecked | ok | error
    verification_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class SyncJob(Base):
    """Tracks every sync execution — pending → running → completed | failed."""

    __tablename__ = "sync_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    triggered_by: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    service: Mapped[str | None] = mapped_column(String(50), nullable=True)  # null = all services
    status: Mapped[str] = mapped_column(String(20), default="pending", nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    records_synced: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class ActivityRecord(Base):
    """A cycling activity ingested from an external source (Intervals.icu or Garmin).

    source / external_id: the primary insert key (used for the unique constraint).
    sources: JSONB array of all services that contributed this record, e.g.
             ["intervals_icu"] or ["intervals_icu", "garmin"] after deduplication.
    source_external_ids: map of service → external_id for every contributing source.
             Used as "memory": before inserting from service X with id Y we check
             whether Y is already present here, which means it was already merged
             into an existing row and we should update that row instead.
    """

    __tablename__ = "activity_records"
    __table_args__ = (UniqueConstraint("user_id", "source", "external_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source: Mapped[str] = mapped_column(String(50), nullable=False)  # primary insert source
    external_id: Mapped[str] = mapped_column(String(200), nullable=False)
    # Provenance tracking
    sources: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default='["unknown"]')
    source_external_ids: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default="{}")
    date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    name: Mapped[str | None] = mapped_column(String(500), nullable=True)
    activity_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    moving_time_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    distance_meters: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    avg_power_watts: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)
    normalized_power_watts: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)
    avg_heart_rate: Mapped[float | None] = mapped_column(Numeric(6, 2), nullable=True)
    training_load: Mapped[float | None] = mapped_column(Numeric(10, 4), nullable=True)
    intensity_factor: Mapped[float | None] = mapped_column(Numeric(8, 4), nullable=True)
    efficiency_factor: Mapped[float | None] = mapped_column(Numeric(8, 4), nullable=True)
    kilojoules: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    raw_data: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class ActivityStream(Base):
    """Per-second (or per-sample) activity stream data fetched from Intervals.icu.

    Each row holds the full channel arrays for one activity — time, watts,
    heartrate, cadence, altitude, distance, etc.  Stored as JSONB so the
    schema stays flexible across different device / activity types.
    """

    __tablename__ = "activity_streams"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    activity_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("activity_records.id", ondelete="CASCADE"),
        nullable=False, unique=True, index=True,
    )
    external_id: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    channels: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default="{}")
    sample_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class DeletedActivity(Base):
    """Tombstone of an activity deleted from the UI.

    Keeps the (source, external_id) pairs of a deleted activity so future
    syncs / imports do not recreate it from Garmin or Intervals.icu.
    """

    __tablename__ = "deleted_activities"
    __table_args__ = (UniqueConstraint("user_id", "source", "external_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source: Mapped[str] = mapped_column(String(50), nullable=False)
    external_id: Mapped[str] = mapped_column(String(200), nullable=False)
    activity_name: Mapped[str | None] = mapped_column(String(300), nullable=True)
    activity_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    deleted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


# WellnessRecord / form_records lives in app.modules.form.models.FormRecord
# SleepRecord lives in app.modules.sleep.models.SleepRecord
# Both are written by integration sync code but owned by their domain modules.


class GarminWorkout(Base):
    """Workout created by this app and pushed to Garmin Connect.

    Tracks only workouts originated here, so the /garmin-workouts list
    endpoint returns our workouts exclusively (not every workout the user
    ever saved in Garmin Connect).
    """

    __tablename__ = "garmin_workouts"
    __table_args__ = (UniqueConstraint("user_id", "garmin_workout_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    garmin_workout_id: Mapped[str] = mapped_column(String(100), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    sport_type: Mapped[str] = mapped_column(String(50), nullable=False, default="cycling")
    estimated_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # TSS objetivo planificado por el atleta/coach (null = sin planificar)
    planned_tss: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    raw_payload: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class ScheduledWorkoutOverride(Base):
    """Local override for a Garmin calendar entry.

    Garmin Connect has no reliable public endpoint to unschedule a workout, so
    "delete from calendar" and "move to another day" are implemented as a local
    hidden/moved marker keyed by (user, workout, original date). The calendar
    endpoint filters out hidden entries and synthesizes a moved entry when the
    Garmin calendar does not return the new date yet.
    """

    __tablename__ = "scheduled_workout_overrides"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "garmin_workout_id",
            "original_date",
            name="uq_scheduled_workout_overrides_user_workout_date",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    garmin_workout_id: Mapped[str] = mapped_column(String(100), nullable=False)
    original_date: Mapped[date] = mapped_column(Date, nullable=False)
    moved_to_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    hidden: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class UserSyncConfig(Base):
    """Per-athlete rate-limit settings and last-sync timestamps."""

    __tablename__ = "user_sync_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    max_syncs_per_hour: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    cooldown_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    intervals_sync_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    garmin_sync_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    last_intervals_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_garmin_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
