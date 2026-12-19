"""Add employer_deducts_tax column to life_plans

Revision ID: 0008
Revises: 0007
Create Date: 2026-03-22
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: Union[str, None] = "0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "life_plans",
        sa.Column("employer_deducts_tax", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        schema="planner",
    )


def downgrade() -> None:
    op.drop_column("life_plans", "employer_deducts_tax", schema="planner")
