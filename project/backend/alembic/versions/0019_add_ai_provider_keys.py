"""add ai_provider_keys and ai_access_grants tables

Revision ID: 0019
Revises: 0018
Create Date: 2026-06-17
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: Union[str, None] = "0018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ── ai_provider_keys ─────────────────────────────────────────────────────
    # user_id = NULL  → platform-owned key (managed by admin)
    # user_id = non-null → athlete's own personal key
    op.create_table(
        "ai_provider_keys",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("provider", sa.String(length=50), nullable=False),
        sa.Column("encrypted_key", sa.Text(), nullable=False),
        sa.Column("model", sa.String(length=100), nullable=False),
        sa.Column("base_url", sa.String(length=255), nullable=True),
        sa.Column("label", sa.String(length=100), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_provider_keys_id", "ai_provider_keys", ["id"])
    op.create_index("ix_ai_provider_keys_user_id", "ai_provider_keys", ["user_id"])

    # ── ai_access_grants ──────────────────────────────────────────────────────
    # Grants an athlete access to a specific platform-owned key
    op.create_table(
        "ai_access_grants",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("athlete_user_id", sa.Integer(), nullable=False),
        sa.Column("key_id", sa.Integer(), nullable=False),
        sa.Column("granted_by_user_id", sa.Integer(), nullable=True),
        sa.Column(
            "granted_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["athlete_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["key_id"], ["ai_provider_keys.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["granted_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("athlete_user_id", "key_id", name="uq_ai_access_grant"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_access_grants_id", "ai_access_grants", ["id"])
    op.create_index(
        "ix_ai_access_grants_athlete_user_id", "ai_access_grants", ["athlete_user_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_ai_access_grants_athlete_user_id", table_name="ai_access_grants")
    op.drop_index("ix_ai_access_grants_id", table_name="ai_access_grants")
    op.drop_table("ai_access_grants")

    op.drop_index("ix_ai_provider_keys_user_id", table_name="ai_provider_keys")
    op.drop_index("ix_ai_provider_keys_id", table_name="ai_provider_keys")
    op.drop_table("ai_provider_keys")
