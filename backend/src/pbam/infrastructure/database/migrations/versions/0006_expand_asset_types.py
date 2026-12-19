"""Expand investment asset types — add ETF, LTF, bond, gold, REIT, crypto

Revision ID: 0006
Revises: 0005
Create Date: 2026-03-21
"""
from typing import Sequence, Union

from alembic import op

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint("ck_investment_assets_type", "investment_assets", schema="planner")
    op.create_check_constraint(
        "ck_investment_assets_type",
        "investment_assets",
        "asset_type IN ('stock','etf','rmf','ssf','ltf','pvd','bond','gold','reit','crypto','general_savings')",
        schema="planner",
    )


def downgrade() -> None:
    op.drop_constraint("ck_investment_assets_type", "investment_assets", schema="planner")
    op.create_check_constraint(
        "ck_investment_assets_type",
        "investment_assets",
        "asset_type IN ('stock','rmf','ssf','pvd','general_savings')",
        schema="planner",
    )
