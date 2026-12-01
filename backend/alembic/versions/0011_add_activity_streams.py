"""add activity_streams table

Revision ID: 0011
Revises: 0010
Create Date: 2026-05-18
"""
from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from alembic import op

revision: str = "0011"
down_revision: Union[str, None] = "0010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "activity_streams",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("activity_id", sa.Integer(), nullable=False),
        sa.Column("external_id", sa.String(length=200), nullable=False),
        sa.Column("channels", JSONB(), nullable=False, server_default="{}"),
        sa.Column("sample_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "fetched_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["activity_id"], ["activity_records.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("activity_id"),
    )
    op.create_index("ix_activity_streams_id", "activity_streams", ["id"])
    op.create_index("ix_activity_streams_activity_id", "activity_streams", ["activity_id"])
    op.create_index("ix_activity_streams_external_id", "activity_streams", ["external_id"])


def downgrade() -> None:
    op.drop_index("ix_activity_streams_external_id", table_name="activity_streams")
    op.drop_index("ix_activity_streams_activity_id", table_name="activity_streams")
    op.drop_index("ix_activity_streams_id", table_name="activity_streams")
    op.drop_table("activity_streams")
