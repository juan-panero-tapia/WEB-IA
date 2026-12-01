"""Add academy instagram posts and assets

Revision ID: 0015
Revises: 0014
Create Date: 2026-06-04
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "academy_instagram_posts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("slug", sa.String(length=320), nullable=False),
        sa.Column("caption", sa.Text(), nullable=True),
        sa.Column("category_id", sa.Integer(), nullable=True),
        sa.Column("tags", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("status", sa.String(length=20), nullable=False, server_default=sa.text("'draft'")),
        sa.Column("source_url", sa.String(length=1000), nullable=False),
        sa.Column("source_info", sa.String(length=500), nullable=True),
        sa.Column("slide_notes", JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("slide_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("pdf_filename", sa.String(length=320), nullable=True),
        sa.Column("author_id", sa.Integer(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["author_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["category_id"], ["academy_categories.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug", name="uq_academy_instagram_posts_slug"),
    )
    op.create_index("ix_academy_instagram_posts_id", "academy_instagram_posts", ["id"])
    op.create_index("ix_academy_instagram_posts_slug", "academy_instagram_posts", ["slug"])
    op.create_index("ix_academy_instagram_posts_category_id", "academy_instagram_posts", ["category_id"])
    op.create_index("ix_academy_instagram_posts_status", "academy_instagram_posts", ["status"])

    op.create_table(
        "academy_instagram_assets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("post_id", sa.Integer(), nullable=False),
        sa.Column("asset_type", sa.String(length=20), nullable=False),
        sa.Column("position", sa.Integer(), nullable=True),
        sa.Column("filename", sa.String(length=320), nullable=False),
        sa.Column("mime_type", sa.String(length=120), nullable=False),
        sa.Column("source_url", sa.String(length=1200), nullable=True),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("byte_size", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["post_id"], ["academy_instagram_posts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_academy_instagram_assets_id", "academy_instagram_assets", ["id"])
    op.create_index("ix_academy_instagram_assets_post_id", "academy_instagram_assets", ["post_id"])
    op.create_index("ix_academy_instagram_assets_asset_type", "academy_instagram_assets", ["asset_type"])
    op.create_index("ix_academy_instagram_assets_position", "academy_instagram_assets", ["position"])


def downgrade():
    op.drop_index("ix_academy_instagram_assets_position", table_name="academy_instagram_assets")
    op.drop_index("ix_academy_instagram_assets_asset_type", table_name="academy_instagram_assets")
    op.drop_index("ix_academy_instagram_assets_post_id", table_name="academy_instagram_assets")
    op.drop_index("ix_academy_instagram_assets_id", table_name="academy_instagram_assets")
    op.drop_table("academy_instagram_assets")

    op.drop_index("ix_academy_instagram_posts_status", table_name="academy_instagram_posts")
    op.drop_index("ix_academy_instagram_posts_category_id", table_name="academy_instagram_posts")
    op.drop_index("ix_academy_instagram_posts_slug", table_name="academy_instagram_posts")
    op.drop_index("ix_academy_instagram_posts_id", table_name="academy_instagram_posts")
    op.drop_table("academy_instagram_posts")
