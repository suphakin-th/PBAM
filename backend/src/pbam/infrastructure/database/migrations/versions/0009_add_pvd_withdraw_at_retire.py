"""Add pvd_withdraw_at_retire column to life_plans

Revision ID: 0009
Revises: 0008
Create Date: 2026-03-22
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: Union[str, None] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "life_plans",
        sa.Column("pvd_withdraw_at_retire", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        schema="planner",
    )


def downgrade() -> None:
    op.drop_column("life_plans", "pvd_withdraw_at_retire", schema="planner")
