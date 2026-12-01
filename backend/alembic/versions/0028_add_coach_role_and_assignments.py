"""add coach role and coach_athletes assignments

Revision ID: 0028
Revises: 0027
Create Date: 2026-11-16
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0028"
down_revision: Union[str, None] = "0027"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ALTER TYPE ... ADD VALUE cannot run inside a transaction on older
    # PostgreSQL versions; autocommit_block keeps this safe everywhere.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'coach'")

    op.create_table(
        "coach_athletes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("coach_id", sa.Integer(), nullable=False),
        sa.Column("athlete_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.ForeignKeyConstraint(["coach_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["athlete_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("coach_id", "athlete_id", name="uq_coach_athletes_coach_athlete"),
    )
    op.create_index("ix_coach_athletes_id", "coach_athletes", ["id"], unique=False)
    op.create_index("ix_coach_athletes_coach_id", "coach_athletes", ["coach_id"], unique=False)
    op.create_index("ix_coach_athletes_athlete_id", "coach_athletes", ["athlete_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_coach_athletes_athlete_id", table_name="coach_athletes")
    op.drop_index("ix_coach_athletes_coach_id", table_name="coach_athletes")
    op.drop_index("ix_coach_athletes_id", table_name="coach_athletes")
    op.drop_table("coach_athletes")
    # PostgreSQL cannot remove a value from an enum type; 'coach' is left in place.
