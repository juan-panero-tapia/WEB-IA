"""Athlete documents (pruebas de esfuerzo e informes del atleta)

Revision ID: 0038
Revises: 0037
Create Date: 2026-11-26
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0038"
down_revision: Union[str, None] = "0037"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "athlete_documents",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("category", sa.String(length=150), nullable=False, server_default="General"),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("filename", sa.String(length=320), nullable=False),
        sa.Column("rel_path", sa.String(length=1000), nullable=False),
        sa.Column("mime", sa.String(length=100), nullable=False, server_default="application/pdf"),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("sha256", sa.String(length=64), nullable=True),
        sa.Column("document_date", sa.Date(), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_athlete_documents_user_id", "athlete_documents", ["user_id"])
    op.create_index("ix_athlete_documents_category", "athlete_documents", ["category"])
    op.create_index("ix_athlete_documents_rel_path", "athlete_documents", ["rel_path"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_athlete_documents_rel_path", table_name="athlete_documents")
    op.drop_index("ix_athlete_documents_category", table_name="athlete_documents")
    op.drop_index("ix_athlete_documents_user_id", table_name="athlete_documents")
    op.drop_table("athlete_documents")
