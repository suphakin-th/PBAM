"""Add savings strategy columns to life_plans

Revision ID: 0010
Revises: 0009
Create Date: 2026-03-26
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0010"
down_revision: Union[str, None] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "life_plans",
        sa.Column("reinvest_surplus", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        schema="planner",
    )
    op.add_column(
        "life_plans",
        sa.Column("emergency_reserve_months", sa.Integer(), nullable=False, server_default=sa.text("6")),
        schema="planner",
    )
    op.add_column(
        "life_plans",
        sa.Column("petty_cash_monthly", sa.Numeric(15, 2), nullable=False, server_default=sa.text("0")),
        schema="planner",
    )


def downgrade() -> None:
    op.drop_column("life_plans", "petty_cash_monthly", schema="planner")
    op.drop_column("life_plans", "emergency_reserve_months", schema="planner")
    op.drop_column("life_plans", "reinvest_surplus", schema="planner")
