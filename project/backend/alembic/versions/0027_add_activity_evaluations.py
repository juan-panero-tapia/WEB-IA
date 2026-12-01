"""add activity evaluations

Revision ID: 0027
Revises: 0026
Create Date: 2026-11-19
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0027"
down_revision: Union[str, None] = "0026"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS activity_evaluations (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            activity_id INTEGER NOT NULL REFERENCES activity_records(id) ON DELETE CASCADE,
            discipline VARCHAR(30) NOT NULL,
            best_power_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            best_distance_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            records_json JSONB NOT NULL DEFAULT '[]'::jsonb,
            has_records BOOLEAN NOT NULL DEFAULT FALSE,
            score NUMERIC(5, 2),
            percentile NUMERIC(5, 2),
            label VARCHAR(40),
            rank INTEGER,
            rank_of INTEGER,
            notified_at TIMESTAMPTZ,
            computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT uq_activity_evaluations_user_activity UNIQUE (user_id, activity_id)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_activity_evaluations_user_id ON activity_evaluations (user_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_activity_evaluations_activity_id ON activity_evaluations (activity_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_activity_evaluations_discipline ON activity_evaluations (discipline)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS activity_evaluations")
