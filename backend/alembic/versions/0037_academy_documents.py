"""Academy documents (biblioteca de PDFs)

Revision ID: 0037
Revises: 0036
Create Date: 2026-11-26
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0037"
down_revision: Union[str, None] = "0036"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "academy_documents",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("course", sa.String(length=150), nullable=False, server_default="General"),
        sa.Column("rel_path", sa.String(length=1000), nullable=False),
        sa.Column("filename", sa.String(length=320), nullable=False),
        sa.Column("mime", sa.String(length=100), nullable=False, server_default="application/pdf"),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("sha256", sa.String(length=64), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_academy_documents_course", "academy_documents", ["course"])
    op.create_index("ix_academy_documents_rel_path", "academy_documents", ["rel_path"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_academy_documents_rel_path", table_name="academy_documents")
    op.drop_index("ix_academy_documents_course", table_name="academy_documents")
    op.drop_table("academy_documents")
