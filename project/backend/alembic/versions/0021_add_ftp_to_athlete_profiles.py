"""add ftp_watts to athlete_profiles

Revision ID: 0021
Revises: 0020
Create Date: 2026-06-25
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0021"
down_revision: Union[str, None] = "0020"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("athlete_profiles", sa.Column("ftp_watts", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("athlete_profiles", "ftp_watts")
