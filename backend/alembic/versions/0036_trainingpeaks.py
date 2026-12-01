"""TrainingPeaks OAuth2 + workouts cache

Revision ID: 0036
Revises: 0035
Create Date: 2026-11-23
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0036"
down_revision: Union[str, None] = "0035"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "trainingpeaks_tokens",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("access_token", sa.Text(), nullable=False),
        sa.Column("refresh_token", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("scope", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_trainingpeaks_tokens_user_id", "trainingpeaks_tokens", ["user_id"], unique=True
    )

    op.create_table(
        "trainingpeaks_workouts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("tp_workout_id", sa.String(length=64), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=True),
        sa.Column("sport", sa.String(length=50), nullable=True),
        sa.Column("workout_type", sa.String(length=30), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column("tss", sa.Numeric(10, 2), nullable=True),
        sa.Column("zone_summary", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("structure", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("raw", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "synced_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id", "tp_workout_id", "workout_type", name="uq_tp_workouts_user_ext_type"
        ),
    )
    op.create_index(
        "ix_trainingpeaks_workouts_user_id", "trainingpeaks_workouts", ["user_id"]
    )
    op.create_index("ix_trainingpeaks_workouts_date", "trainingpeaks_workouts", ["date"])


def downgrade() -> None:
    op.drop_index("ix_trainingpeaks_workouts_date", table_name="trainingpeaks_workouts")
    op.drop_index("ix_trainingpeaks_workouts_user_id", table_name="trainingpeaks_workouts")
    op.drop_table("trainingpeaks_workouts")
    op.drop_index("ix_trainingpeaks_tokens_user_id", table_name="trainingpeaks_tokens")
    op.drop_table("trainingpeaks_tokens")
