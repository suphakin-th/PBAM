"""Add comprehensive tax deduction columns to life_plans

Revision ID: 0007
Revises: 0006
Create Date: 2026-03-21
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Personal & family
    op.add_column("life_plans", sa.Column("has_spouse_no_income", sa.Boolean(), nullable=False, server_default="false"), schema="planner")
    op.add_column("life_plans", sa.Column("children_count", sa.Integer(), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("children_born_2018_plus", sa.Integer(), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("parent_care_count", sa.Integer(), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("disabled_care_count", sa.Integer(), nullable=False, server_default="0"), schema="planner")

    # Insurance & investment
    op.add_column("life_plans", sa.Column("life_insurance_premium", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("health_insurance_premium", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("parent_health_insurance", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("pension_insurance_yearly", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("thai_esg_yearly", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("national_savings_fund", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("social_enterprise_invest", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("tisa_yearly", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")

    # Government measures
    op.add_column("life_plans", sa.Column("housing_loan_interest", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")

    # Donations
    op.add_column("life_plans", sa.Column("hospital_donation", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")
    op.add_column("life_plans", sa.Column("political_donation", sa.Numeric(15, 2), nullable=False, server_default="0"), schema="planner")

    # Country/tax regime selector
    op.add_column("life_plans", sa.Column("tax_country", sa.String(5), nullable=False, server_default="TH"), schema="planner")


def downgrade() -> None:
    for col in [
        "has_spouse_no_income", "children_count", "children_born_2018_plus",
        "parent_care_count", "disabled_care_count",
        "life_insurance_premium", "health_insurance_premium", "parent_health_insurance",
        "pension_insurance_yearly", "thai_esg_yearly", "national_savings_fund",
        "social_enterprise_invest", "tisa_yearly",
        "housing_loan_interest", "hospital_donation", "political_donation",
        "tax_country",
    ]:
        op.drop_column("life_plans", col, schema="planner")
