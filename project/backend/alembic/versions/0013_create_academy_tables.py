"""Create academy_categories and academy_articles tables

Revision ID: 0013
Revises: 0012
Create Date: 2026-05-18
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "academy_categories",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("slug", sa.String(120), nullable=False),
        sa.Column("parent_id", sa.Integer(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["parent_id"], ["academy_categories.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug", name="uq_academy_categories_slug"),
    )
    op.create_index("ix_academy_categories_id", "academy_categories", ["id"])
    op.create_index("ix_academy_categories_slug", "academy_categories", ["slug"])
    op.create_index("ix_academy_categories_parent_id", "academy_categories", ["parent_id"])

    op.create_table(
        "academy_articles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("slug", sa.String(320), nullable=False),
        sa.Column("body", sa.Text(), nullable=False, server_default=""),
        sa.Column("category_id", sa.Integer(), nullable=True),
        sa.Column("tags", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'draft'")),
        sa.Column("source_info", sa.String(500), nullable=True),
        sa.Column("author_id", sa.Integer(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["category_id"], ["academy_categories.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["author_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug", name="uq_academy_articles_slug"),
    )
    op.create_index("ix_academy_articles_id", "academy_articles", ["id"])
    op.create_index("ix_academy_articles_slug", "academy_articles", ["slug"])
    op.create_index("ix_academy_articles_category_id", "academy_articles", ["category_id"])
    op.create_index("ix_academy_articles_status", "academy_articles", ["status"])


def downgrade():
    op.drop_index("ix_academy_articles_status", table_name="academy_articles")
    op.drop_index("ix_academy_articles_category_id", table_name="academy_articles")
    op.drop_index("ix_academy_articles_slug", table_name="academy_articles")
    op.drop_index("ix_academy_articles_id", table_name="academy_articles")
    op.drop_table("academy_articles")
    op.drop_index("ix_academy_categories_parent_id", table_name="academy_categories")
    op.drop_index("ix_academy_categories_slug", table_name="academy_categories")
    op.drop_index("ix_academy_categories_id", table_name="academy_categories")
    op.drop_table("academy_categories")
