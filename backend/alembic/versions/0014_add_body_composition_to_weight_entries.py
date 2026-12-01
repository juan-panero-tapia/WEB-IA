"""Add body composition columns to weight_entries

Revision ID: 0014
Revises: 0013
Create Date: 2026-05-27
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: Union[str, None] = "0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = {column["name"] for column in inspector.get_columns("weight_entries")}

    columns = [
        ("muscle_mass_kg", sa.Numeric(6, 2)),
        ("water_percentage", sa.Numeric(5, 2)),
        ("bone_mass_kg", sa.Numeric(5, 2)),
        ("body_fat_percentage", sa.Numeric(5, 2)),
        ("visceral_fat", sa.Numeric(4, 1)),
        ("bmi", sa.Numeric(4, 1)),
    ]

    for name, column_type in columns:
        if name not in existing:
            op.add_column("weight_entries", sa.Column(name, column_type, nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = {column["name"] for column in inspector.get_columns("weight_entries")}

    for name in ["bmi", "visceral_fat", "body_fat_percentage", "bone_mass_kg", "water_percentage", "muscle_mass_kg"]:
        if name in existing:
            op.drop_column("weight_entries", name)
