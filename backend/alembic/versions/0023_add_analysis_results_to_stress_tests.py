"""add analysis_results to stress_tests

Revision ID: 0023
Revises: 0022
Create Date: 2026-07-08
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0023"
down_revision: Union[str, None] = "0022"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Use IF NOT EXISTS in case the column was applied outside of Alembic
    op.execute(
        "ALTER TABLE stress_tests ADD COLUMN IF NOT EXISTS analysis_results JSONB"
    )


def downgrade() -> None:
    op.drop_column("stress_tests", "analysis_results")
