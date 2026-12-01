"""add deleted activities tombstones

Revision ID: 0027
Revises: 0026
Create Date: 2026-11-12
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
        CREATE TABLE IF NOT EXISTS deleted_activities (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            source VARCHAR(50) NOT NULL,
            external_id VARCHAR(200) NOT NULL,
            activity_name VARCHAR(300),
            activity_date DATE,
            deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_deleted_activities_user_source_external
                UNIQUE (user_id, source, external_id)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_deleted_activities_user_id ON deleted_activities (user_id)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_deleted_activities_user_id")
    op.execute("DROP TABLE IF EXISTS deleted_activities")
