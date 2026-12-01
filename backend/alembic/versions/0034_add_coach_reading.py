"""add AI coach reading to activity evaluations

Revision ID: 0034
Revises: 0033
Create Date: 2026-11-19
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0034"
down_revision: Union[str, None] = "0033"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE activity_evaluations "
        "ADD COLUMN IF NOT EXISTS coach_reading_json JSONB NOT NULL DEFAULT '{}'::jsonb"
    )
    op.execute(
        "ALTER TABLE activity_evaluations "
        "ADD COLUMN IF NOT EXISTS coach_reading_at TIMESTAMPTZ"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE activity_evaluations DROP COLUMN IF EXISTS coach_reading_at")
    op.execute("ALTER TABLE activity_evaluations DROP COLUMN IF EXISTS coach_reading_json")
