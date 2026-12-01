"""workout templates library

Revision ID: 0031
Revises: 0030
Create Date: 2026-11-17
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0031"
down_revision: Union[str, None] = "0030"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "workout_templates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "owner_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column(
            "sport_type",
            sa.String(length=50),
            nullable=False,
            server_default="cycling",
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("planned_tss", sa.Numeric(10, 2), nullable=True),
        sa.Column("structure", JSONB, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.create_index(
        "ix_workout_templates_owner_user_id", "workout_templates", ["owner_user_id"]
    )
    op.create_index("ix_workout_templates_category", "workout_templates", ["category"])


def downgrade() -> None:
    op.drop_index("ix_workout_templates_category", table_name="workout_templates")
    op.drop_index("ix_workout_templates_owner_user_id", table_name="workout_templates")
    op.drop_table("workout_templates")
