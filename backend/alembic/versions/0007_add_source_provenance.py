"""add source provenance to activity_records and sleep_records

Revision ID: 0007
Revises: 0006
Create Date: 2026-05-17

Adds:
  activity_records.sources           — JSONB array of all contributing services
  activity_records.source_external_ids — JSONB map {service: external_id}
  sleep_records.source               — which service provided this record
  sleep_records unique constraint updated to include source

Existing rows are backfilled from the current `source` / `external_id` columns.
The old unique constraint on sleep_records(user_id, date) is replaced with
(user_id, date, source) so multiple sources can coexist for the same night.
"""
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ── activity_records: add provenance columns ───────────────────────────────
    op.add_column(
        "activity_records",
        sa.Column(
            "sources",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[\"unknown\"]'::jsonb"),
        ),
    )
    op.add_column(
        "activity_records",
        sa.Column(
            "source_external_ids",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    # Backfill from existing source / external_id
    op.execute(
        """
        UPDATE activity_records
        SET
            sources            = jsonb_build_array(source),
            source_external_ids = jsonb_build_object(source, external_id)
        """
    )

    # ── sleep_records: add source column ──────────────────────────────────────
    op.add_column(
        "sleep_records",
        sa.Column(
            "source",
            sa.String(50),
            nullable=False,
            server_default="garmin",
        ),
    )
    # Replace unique(user_id, date) with unique(user_id, date, source)
    op.drop_constraint("sleep_records_user_id_date_key", "sleep_records", type_="unique")
    op.create_unique_constraint(
        "uq_sleep_records_user_date_source",
        "sleep_records",
        ["user_id", "date", "source"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_sleep_records_user_date_source", "sleep_records", type_="unique")
    op.create_unique_constraint(
        "sleep_records_user_id_date_key", "sleep_records", ["user_id", "date"]
    )
    op.drop_column("sleep_records", "source")
    op.drop_column("activity_records", "source_external_ids")
    op.drop_column("activity_records", "sources")
