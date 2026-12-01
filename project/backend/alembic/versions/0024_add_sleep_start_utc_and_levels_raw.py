"""add sleep_start_utc and sleep_levels_raw to sleep_records

Revision ID: 0024
Revises: 0023
Create Date: 2026-07-09

Adds two columns to sleep_records that were present in the ORM model but
never included in any migration, causing Garmin sleep sync to fail with a
column-does-not-exist error that rolled back the entire sync session.

  sleep_records.sleep_start_utc  -- TIMESTAMPTZ NULL (Garmin sleepStartTimestampGMT)
  sleep_records.sleep_levels_raw -- JSONB NULL        (Garmin sleepLevels epochs)
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0024"
down_revision: Union[str, None] = "0023"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Use IF NOT EXISTS in case columns were applied outside Alembic
    op.execute(
        "ALTER TABLE sleep_records ADD COLUMN IF NOT EXISTS sleep_start_utc TIMESTAMPTZ"
    )
    op.execute(
        "ALTER TABLE sleep_records ADD COLUMN IF NOT EXISTS sleep_levels_raw JSONB"
    )


def downgrade() -> None:
    op.drop_column("sleep_records", "sleep_levels_raw")
    op.drop_column("sleep_records", "sleep_start_utc")
