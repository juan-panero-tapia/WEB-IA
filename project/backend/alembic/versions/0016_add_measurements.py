"""Add measurement definitions and entries

Revision ID: 0016
Revises: 0015
Create Date: 2026-06-15
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "measurement_definitions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("color", sa.String(length=20), nullable=True),
        sa.Column("fields", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_measurement_definitions_id", "measurement_definitions", ["id"])
    op.create_index("ix_measurement_definitions_user_id", "measurement_definitions", ["user_id"])

    op.create_table(
        "measurement_entries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("definition_id", sa.Integer(), nullable=False),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("values", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["definition_id"], ["measurement_definitions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_measurement_entries_id", "measurement_entries", ["id"])
    op.create_index("ix_measurement_entries_user_id", "measurement_entries", ["user_id"])
    op.create_index("ix_measurement_entries_definition_id", "measurement_entries", ["definition_id"])
    op.create_index("ix_measurement_entries_measured_at", "measurement_entries", ["measured_at"])


def downgrade():
    op.drop_index("ix_measurement_entries_measured_at", table_name="measurement_entries")
    op.drop_index("ix_measurement_entries_definition_id", table_name="measurement_entries")
    op.drop_index("ix_measurement_entries_user_id", table_name="measurement_entries")
    op.drop_index("ix_measurement_entries_id", table_name="measurement_entries")
    op.drop_table("measurement_entries")

    op.drop_index("ix_measurement_definitions_user_id", table_name="measurement_definitions")
    op.drop_index("ix_measurement_definitions_id", table_name="measurement_definitions")
    op.drop_table("measurement_definitions")
