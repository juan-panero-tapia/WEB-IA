"""add training metrics and zones to athlete profiles

Revision ID: 0029
Revises: 0028
Create Date: 2026-11-16
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0029"
down_revision: Union[str, None] = "0028"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE athlete_profiles ADD COLUMN IF NOT EXISTS cp_watts INTEGER")
    op.execute("ALTER TABLE athlete_profiles ADD COLUMN IF NOT EXISTS frc_joules INTEGER")
    op.execute("ALTER TABLE athlete_profiles ADD COLUMN IF NOT EXISTS max_heart_rate INTEGER")
    op.execute("ALTER TABLE athlete_profiles ADD COLUMN IF NOT EXISTS power_zones JSONB")
    op.execute("ALTER TABLE athlete_profiles ADD COLUMN IF NOT EXISTS hr_zones JSONB")


def downgrade() -> None:
    op.drop_column("athlete_profiles", "hr_zones")
    op.drop_column("athlete_profiles", "power_zones")
    op.drop_column("athlete_profiles", "max_heart_rate")
    op.drop_column("athlete_profiles", "frc_joules")
    op.drop_column("athlete_profiles", "cp_watts")
