"""roles analyst/self_coached, AI profile settings and daily AI usage

Revision ID: 0032
Revises: 0031
Create Date: 2026-11-18
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0032"
down_revision: Union[str, None] = "0031"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ALTER TYPE ... ADD VALUE cannot run inside a transaction on older
    # PostgreSQL versions; autocommit_block keeps this safe everywhere.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'analyst'")
        op.execute("ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'self_coached'")

    op.add_column(
        "athlete_profiles",
        sa.Column("ai_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "athlete_profiles",
        sa.Column(
            "ai_daily_token_limit", sa.Integer(), nullable=False, server_default="100000"
        ),
    )

    op.create_table(
        "ai_usage_daily",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("tokens_in", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tokens_out", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("requests", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "date", name="uq_ai_usage_daily_user_date"),
    )
    op.create_index("ix_ai_usage_daily_user_id", "ai_usage_daily", ["user_id"])
    op.create_index("ix_ai_usage_daily_date", "ai_usage_daily", ["date"])


def downgrade() -> None:
    op.drop_index("ix_ai_usage_daily_date", table_name="ai_usage_daily")
    op.drop_index("ix_ai_usage_daily_user_id", table_name="ai_usage_daily")
    op.drop_table("ai_usage_daily")
    op.drop_column("athlete_profiles", "ai_daily_token_limit")
    op.drop_column("athlete_profiles", "ai_enabled")
    # PostgreSQL cannot remove values from an enum type; they are left in place.
