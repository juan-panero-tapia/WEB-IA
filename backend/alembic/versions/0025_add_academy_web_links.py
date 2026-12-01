"""add academy web links

Revision ID: 0025
Revises: 0024
Create Date: 2026-09-16
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0025"
down_revision: Union[str, None] = "0024"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "academy_web_links",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("url", sa.String(length=1200), nullable=False),
        sa.Column("category_id", sa.Integer(), nullable=True),
        sa.Column("tags", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default=sa.text("'draft'")),
        sa.Column("author_id", sa.Integer(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["author_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["category_id"], ["academy_categories.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_academy_web_links_id", "academy_web_links", ["id"])
    op.create_index("ix_academy_web_links_category_id", "academy_web_links", ["category_id"])
    op.create_index("ix_academy_web_links_status", "academy_web_links", ["status"])


def downgrade() -> None:
    op.drop_index("ix_academy_web_links_status", table_name="academy_web_links")
    op.drop_index("ix_academy_web_links_category_id", table_name="academy_web_links")
    op.drop_index("ix_academy_web_links_id", table_name="academy_web_links")
    op.drop_table("academy_web_links")
