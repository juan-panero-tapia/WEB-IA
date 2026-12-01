"""create stress tests

Revision ID: 0005
Revises: 0004
Create Date: 2026-05-17
"""
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "stress_tests",
        sa.Column("id", sa.Integer, primary_key=True, index=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("test_type", sa.String(50), nullable=False, server_default="custom"),
        sa.Column("date", sa.Date, nullable=False),
        sa.Column("notes", sa.Text, nullable=True),
        sa.Column("expected_values", JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("column_meta", JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("file_name", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "stress_test_data_points",
        sa.Column("id", sa.Integer, primary_key=True, index=True),
        sa.Column("test_id", sa.Integer, sa.ForeignKey("stress_tests.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("elapsed_seconds", sa.Float, nullable=False),
        sa.Column("values", JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("seq", sa.Integer, nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_table("stress_test_data_points")
    op.drop_table("stress_tests")
