"""create integrations tables

Revision ID: 0003
Revises: 0002
Create Date: 2026-05-16

Tables created:
  integration_credentials — encrypted per-user per-service credentials
  sync_jobs               — async sync execution tracking
  activity_records        — cycling activities from Intervals.icu / Garmin
  wellness_records        — CTL/ATL/TSB/HRV from Intervals.icu
  sleep_records           — nightly sleep from Garmin
  user_sync_configs       — rate-limit settings and last-sync timestamps
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "integration_credentials",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("service", sa.String(50), nullable=False),
        sa.Column("encrypted_data", sa.Text(), nullable=False),
        sa.Column("is_configured", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("verification_status", sa.String(20), nullable=False, server_default="unchecked"),
        sa.Column("verification_message", sa.Text(), nullable=True),
        sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "service"),
    )
    op.create_index("ix_integration_credentials_id", "integration_credentials", ["id"])
    op.create_index("ix_integration_credentials_user_id", "integration_credentials", ["user_id"])

    op.create_table(
        "sync_jobs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("triggered_by", sa.Integer(), nullable=True),
        sa.Column("service", sa.String(50), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("records_synced", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["triggered_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_sync_jobs_id", "sync_jobs", ["id"])
    op.create_index("ix_sync_jobs_user_id", "sync_jobs", ["user_id"])

    op.create_table(
        "activity_records",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("source", sa.String(50), nullable=False),
        sa.Column("external_id", sa.String(200), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("name", sa.String(500), nullable=True),
        sa.Column("activity_type", sa.String(100), nullable=True),
        sa.Column("moving_time_seconds", sa.Integer(), nullable=True),
        sa.Column("distance_meters", sa.Numeric(12, 2), nullable=True),
        sa.Column("avg_power_watts", sa.Numeric(8, 2), nullable=True),
        sa.Column("normalized_power_watts", sa.Numeric(8, 2), nullable=True),
        sa.Column("avg_heart_rate", sa.Numeric(6, 2), nullable=True),
        sa.Column("training_load", sa.Numeric(10, 4), nullable=True),
        sa.Column("intensity_factor", sa.Numeric(8, 4), nullable=True),
        sa.Column("efficiency_factor", sa.Numeric(8, 4), nullable=True),
        sa.Column("kilojoules", sa.Numeric(10, 2), nullable=True),
        sa.Column("raw_data", JSONB(), nullable=True),
        sa.Column("synced_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "source", "external_id"),
    )
    op.create_index("ix_activity_records_id", "activity_records", ["id"])
    op.create_index("ix_activity_records_user_id", "activity_records", ["user_id"])
    op.create_index("ix_activity_records_date", "activity_records", ["date"])

    op.create_table(
        "wellness_records",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("source", sa.String(50), nullable=False, server_default="intervals_icu"),
        sa.Column("ctl", sa.Numeric(8, 4), nullable=True),
        sa.Column("atl", sa.Numeric(8, 4), nullable=True),
        sa.Column("tsb", sa.Numeric(8, 4), nullable=True),
        sa.Column("hrv", sa.Numeric(8, 4), nullable=True),
        sa.Column("resting_hr", sa.Integer(), nullable=True),
        sa.Column("synced_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "date", "source"),
    )
    op.create_index("ix_wellness_records_id", "wellness_records", ["id"])
    op.create_index("ix_wellness_records_user_id", "wellness_records", ["user_id"])
    op.create_index("ix_wellness_records_date", "wellness_records", ["date"])

    op.create_table(
        "sleep_records",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("total_sleep_seconds", sa.Integer(), nullable=True),
        sa.Column("deep_sleep_seconds", sa.Integer(), nullable=True),
        sa.Column("rem_sleep_seconds", sa.Integer(), nullable=True),
        sa.Column("light_sleep_seconds", sa.Integer(), nullable=True),
        sa.Column("awake_count", sa.Integer(), nullable=True),
        sa.Column("avg_spo2", sa.Numeric(6, 2), nullable=True),
        sa.Column("avg_heart_rate", sa.Integer(), nullable=True),
        sa.Column("avg_respiration", sa.Numeric(6, 2), nullable=True),
        sa.Column("sleep_score", sa.Integer(), nullable=True),
        sa.Column("synced_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "date"),
    )
    op.create_index("ix_sleep_records_id", "sleep_records", ["id"])
    op.create_index("ix_sleep_records_user_id", "sleep_records", ["user_id"])
    op.create_index("ix_sleep_records_date", "sleep_records", ["date"])

    op.create_table(
        "user_sync_configs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("max_syncs_per_hour", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("cooldown_seconds", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("intervals_sync_from", sa.Date(), nullable=True),
        sa.Column("garmin_sync_from", sa.Date(), nullable=True),
        sa.Column("last_intervals_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_garmin_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )
    op.create_index("ix_user_sync_configs_id", "user_sync_configs", ["id"])
    op.create_index("ix_user_sync_configs_user_id", "user_sync_configs", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_user_sync_configs_user_id", table_name="user_sync_configs")
    op.drop_index("ix_user_sync_configs_id", table_name="user_sync_configs")
    op.drop_table("user_sync_configs")

    op.drop_index("ix_sleep_records_date", table_name="sleep_records")
    op.drop_index("ix_sleep_records_user_id", table_name="sleep_records")
    op.drop_index("ix_sleep_records_id", table_name="sleep_records")
    op.drop_table("sleep_records")

    op.drop_index("ix_wellness_records_date", table_name="wellness_records")
    op.drop_index("ix_wellness_records_user_id", table_name="wellness_records")
    op.drop_index("ix_wellness_records_id", table_name="wellness_records")
    op.drop_table("wellness_records")

    op.drop_index("ix_activity_records_date", table_name="activity_records")
    op.drop_index("ix_activity_records_user_id", table_name="activity_records")
    op.drop_index("ix_activity_records_id", table_name="activity_records")
    op.drop_table("activity_records")

    op.drop_index("ix_sync_jobs_user_id", table_name="sync_jobs")
    op.drop_index("ix_sync_jobs_id", table_name="sync_jobs")
    op.drop_table("sync_jobs")

    op.drop_index("ix_integration_credentials_user_id", table_name="integration_credentials")
    op.drop_index("ix_integration_credentials_id", table_name="integration_credentials")
    op.drop_table("integration_credentials")
