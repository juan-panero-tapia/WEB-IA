"""add garmin_workouts table

Revision ID: 0020
Revises: 0019
Create Date: 2026-06-18
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0020"
down_revision: Union[str, None] = "0019"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "garmin_workouts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("garmin_workout_id", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("sport_type", sa.String(length=50), nullable=False, server_default="cycling"),
        sa.Column("estimated_duration_seconds", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "garmin_workout_id", name="uq_garmin_workouts_user_garmin_id"),
    )
    op.create_index("ix_garmin_workouts_id", "garmin_workouts", ["id"])
    op.create_index("ix_garmin_workouts_user_id", "garmin_workouts", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_garmin_workouts_user_id", table_name="garmin_workouts")
    op.drop_index("ix_garmin_workouts_id", table_name="garmin_workouts")
    op.drop_table("garmin_workouts")
