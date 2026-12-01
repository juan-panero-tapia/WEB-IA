"""planned TSS on garmin workouts + local scheduled-workout overrides

Revision ID: 0030
Revises: 0029
Create Date: 2026-11-17
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0030"
down_revision: Union[str, None] = "0029"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # TSS objetivo del entrenamiento (0–2000; null = sin planificar)
    op.execute(
        "ALTER TABLE garmin_workouts "
        "ADD COLUMN IF NOT EXISTS planned_tss NUMERIC(10, 2)"
    )

    # Garmin no expone una API fiable para desprogramar un workout del
    # calendario. Guardamos aqui los "ocultados/movidos" en local para que el
    # calendario unico no muestre el workout en su fecha original.
    op.create_table(
        "scheduled_workout_overrides",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("garmin_workout_id", sa.String(length=100), nullable=False),
        sa.Column("original_date", sa.Date(), nullable=False),
        sa.Column("moved_to_date", sa.Date(), nullable=True),
        sa.Column("hidden", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            "user_id",
            "garmin_workout_id",
            "original_date",
            name="uq_scheduled_workout_overrides_user_workout_date",
        ),
    )


def downgrade() -> None:
    op.drop_table("scheduled_workout_overrides")
    op.drop_column("garmin_workouts", "planned_tss")
