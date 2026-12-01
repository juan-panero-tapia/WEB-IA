"""create recovery tables

Revision ID: 0004
Revises: 0003
Create Date: 2026-05-17

Tables created:
  weight_entries    — daily weight log (manual or synced from Garmin)
  wellness_config   — global singleton config for survey fields
  wellness_entries  — daily athlete wellness survey responses
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0004"
down_revision: Union[str, None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "weight_entries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("weight_kg", sa.Numeric(6, 2), nullable=False),
        sa.Column("source", sa.String(20), nullable=False, server_default="manual"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "date", name="uq_weight_entries_user_date"),
    )
    op.create_index("ix_weight_entries_id", "weight_entries", ["id"])
    op.create_index("ix_weight_entries_user_id", "weight_entries", ["user_id"])

    op.create_table(
        "wellness_config",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("fields", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "wellness_entries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("values", JSONB(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "date", name="uq_wellness_entries_user_date"),
    )
    op.create_index("ix_wellness_entries_id", "wellness_entries", ["id"])
    op.create_index("ix_wellness_entries_user_id", "wellness_entries", ["user_id"])
    op.create_index("ix_wellness_entries_date", "wellness_entries", ["date"])


def downgrade() -> None:
    op.drop_index("ix_wellness_entries_date", table_name="wellness_entries")
    op.drop_index("ix_wellness_entries_user_id", table_name="wellness_entries")
    op.drop_index("ix_wellness_entries_id", table_name="wellness_entries")
    op.drop_table("wellness_entries")

    op.drop_table("wellness_config")

    op.drop_index("ix_weight_entries_user_id", table_name="weight_entries")
    op.drop_index("ix_weight_entries_id", table_name="weight_entries")
    op.drop_table("weight_entries")
