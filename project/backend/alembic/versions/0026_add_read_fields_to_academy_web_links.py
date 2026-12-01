"""add read fields to academy web links

Revision ID: 0026
Revises: 0025
Create Date: 2026-09-16
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0026"
down_revision: Union[str, None] = "0025"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE academy_web_links ADD COLUMN IF NOT EXISTS read_status VARCHAR(20) NOT NULL DEFAULT 'pending'"
    )
    op.execute(
        "ALTER TABLE academy_web_links ADD COLUMN IF NOT EXISTS fetched_title VARCHAR(500)"
    )
    op.execute(
        "ALTER TABLE academy_web_links ADD COLUMN IF NOT EXISTS content_text TEXT"
    )
    op.execute(
        "ALTER TABLE academy_web_links ADD COLUMN IF NOT EXISTS read_error VARCHAR(500)"
    )
    op.execute(
        "ALTER TABLE academy_web_links ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_academy_web_links_read_status ON academy_web_links (read_status)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_academy_web_links_read_status")
    op.drop_column("academy_web_links", "read_at")
    op.drop_column("academy_web_links", "read_error")
    op.drop_column("academy_web_links", "content_text")
    op.drop_column("academy_web_links", "fetched_title")
    op.drop_column("academy_web_links", "read_status")
