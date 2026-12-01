"""drop recovery_score_config table

The composite "recovery score" concept was removed: each domain (training,
form, sleep, wellness) now has its own dedicated view rather than being
combined into a single weighted score.

Revision ID: 0009
Revises: 0008
Create Date: 2026-05-18
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_table("recovery_score_config")


def downgrade() -> None:
    op.create_table(
        "recovery_score_config",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "weights",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text(
                "'{\"hrv\": 0.30, \"resting_hr\": 0.20, \"sleep_duration\": 0.20, \"sleep_quality\": 0.15, \"wellness_avg\": 0.15}'::jsonb"
            ),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
