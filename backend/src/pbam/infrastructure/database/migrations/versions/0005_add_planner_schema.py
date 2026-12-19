"""Add planner schema — life plans, investment assets, goals, market prices

Revision ID: 0005
Revises: 0004
Create Date: 2026-03-21
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE SCHEMA IF NOT EXISTS planner")

    # ── planner.life_plans ────────────────────────────────────────────────────
    op.create_table(
        "life_plans",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.Text, nullable=False),
        # Personal
        sa.Column("current_age", sa.Integer, nullable=False),
        sa.Column("retire_age", sa.Integer, nullable=False),
        sa.Column("end_age", sa.Integer, nullable=False),
        # Income
        sa.Column("gross_salary", sa.Numeric(15, 2), nullable=False),
        sa.Column("side_income_monthly", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("pvd_rate", sa.Numeric(5, 2), nullable=False, server_default="0"),
        sa.Column("pvd_employer_rate", sa.Numeric(5, 2), nullable=False, server_default="0"),
        sa.Column("social_security_monthly", sa.Numeric(10, 2), nullable=False, server_default="875"),
        sa.Column("insurance_yearly", sa.Numeric(15, 2), nullable=False, server_default="0"),
        # Growth
        sa.Column("salary_growth_pct", sa.Numeric(5, 2), nullable=False, server_default="5"),
        sa.Column("side_income_growth_pct", sa.Numeric(5, 2), nullable=False, server_default="3"),
        sa.Column("inflation_pct", sa.Numeric(5, 2), nullable=False, server_default="3"),
        sa.Column("invest_return_work_pct", sa.Numeric(5, 2), nullable=False, server_default="7"),
        sa.Column("invest_return_retire_pct", sa.Numeric(5, 2), nullable=False, server_default="4"),
        # Retirement
        sa.Column("retire_spend_monthly", sa.Numeric(15, 2), nullable=False, server_default="50000"),
        # Tax deductions
        sa.Column("e_receipt", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("travel_deduct", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("donation", sa.Numeric(15, 2), nullable=False, server_default="0"),
        # Balances
        sa.Column("cash_savings", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("pvd_balance", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("rmf_balance", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("ssf_balance", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("general_save_per_month", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("rmf_per_month", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("ssf_per_month", sa.Numeric(15, 2), nullable=False, server_default="0"),
        # API
        sa.Column("market_api_provider", sa.String(30), nullable=False, server_default="itick"),
        sa.Column("market_api_key", sa.Text, nullable=False, server_default=""),
        # Meta
        sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        schema="planner",
    )
    op.create_index("ix_life_plans_user", "life_plans", ["user_id"], schema="planner",
                    postgresql_where=sa.text("deleted_at IS NULL"))

    # ── planner.investment_assets ──────────────────────────────────────────────
    op.create_table(
        "investment_assets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("plan_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("symbol", sa.String(20), nullable=False),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("exchange", sa.String(10), nullable=False, server_default="SET"),
        sa.Column("asset_type", sa.String(20), nullable=False, server_default="stock"),
        sa.Column("current_price", sa.Numeric(15, 4), nullable=False, server_default="0"),
        sa.Column("dividend_per_share", sa.Numeric(15, 4), nullable=False, server_default="0"),
        sa.Column("current_shares", sa.Numeric(15, 4), nullable=False, server_default="0"),
        sa.Column("dca_shares_per_month", sa.Numeric(15, 4), nullable=False, server_default="0"),
        sa.Column("dca_amount_per_month", sa.Numeric(15, 4), nullable=False, server_default="0"),
        sa.Column("drip_enabled", sa.Boolean, nullable=False, server_default=sa.text("true")),
        sa.Column("price_growth_pct", sa.Numeric(5, 2), nullable=False, server_default="5"),
        sa.Column("dividend_growth_pct", sa.Numeric(5, 2), nullable=False, server_default="3"),
        sa.Column("sort_order", sa.Integer, nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "asset_type IN ('stock','etf','rmf','ssf','ltf','pvd','bond','gold','reit','crypto','general_savings')",
            name="ck_investment_assets_type",
        ),
        schema="planner",
    )
    op.create_index("ix_investment_assets_plan", "investment_assets", ["plan_id"], schema="planner",
                    postgresql_where=sa.text("deleted_at IS NULL"))

    # ── planner.goals ─────────────────────────────────────────────────────────
    op.create_table(
        "goals",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("plan_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("goal_type", sa.String(20), nullable=False),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("target_amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("target_age", sa.Integer, nullable=False),
        sa.Column("down_payment_pct", sa.Numeric(5, 2), nullable=False, server_default="100"),
        sa.Column("notes", sa.Text, nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "goal_type IN ('house','car','education','travel','emergency','custom')",
            name="ck_goals_type",
        ),
        schema="planner",
    )
    op.create_index("ix_goals_plan", "goals", ["plan_id"], schema="planner",
                    postgresql_where=sa.text("deleted_at IS NULL"))

    # ── planner.market_prices ─────────────────────────────────────────────────
    op.create_table(
        "market_prices",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("symbol", sa.String(20), nullable=False),
        sa.Column("exchange", sa.String(10), nullable=False, server_default="SET"),
        sa.Column("price", sa.Numeric(15, 4), nullable=False),
        sa.Column("dividend_per_share", sa.Numeric(15, 4), nullable=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("provider", sa.String(30), nullable=False, server_default=""),
        schema="planner",
    )
    op.create_index("ix_market_prices_symbol", "market_prices", ["symbol", "exchange"], schema="planner")


def downgrade() -> None:
    op.drop_table("market_prices", schema="planner")
    op.drop_table("goals", schema="planner")
    op.drop_table("investment_assets", schema="planner")
    op.drop_table("life_plans", schema="planner")
    op.execute("DROP SCHEMA IF EXISTS planner")
