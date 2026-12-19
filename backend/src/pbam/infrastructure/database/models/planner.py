"""SQLAlchemy ORM models for the planner schema."""
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from pbam.infrastructure.database.connection import Base


class LifePlanModel(Base):
    __tablename__ = "life_plans"
    __table_args__ = (
        Index("ix_life_plans_user", "user_id", postgresql_where="deleted_at IS NULL"),
        {"schema": "planner"},
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)

    # Personal
    current_age: Mapped[int] = mapped_column(Integer, nullable=False)
    retire_age: Mapped[int] = mapped_column(Integer, nullable=False)
    end_age: Mapped[int] = mapped_column(Integer, nullable=False)

    # Income
    gross_salary: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    side_income_monthly: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    pvd_rate: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=0)
    pvd_employer_rate: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=0)
    social_security_monthly: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=875)
    insurance_yearly: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)

    # Growth assumptions
    salary_growth_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=5)
    side_income_growth_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=3)
    inflation_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=3)
    invest_return_work_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=7)
    invest_return_retire_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=4)

    # Retirement
    retire_spend_monthly: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=50000)

    # Tax deductions — personal & family
    has_spouse_no_income: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    children_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    children_born_2018_plus: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    parent_care_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    disabled_care_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # Tax deductions — insurance & investment
    life_insurance_premium: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    health_insurance_premium: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    parent_health_insurance: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    pension_insurance_yearly: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    thai_esg_yearly: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    national_savings_fund: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    social_enterprise_invest: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    tisa_yearly: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)

    # Tax deductions — government measures
    housing_loan_interest: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    e_receipt: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    travel_deduct: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)

    # Tax deductions — donations
    donation: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    hospital_donation: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    political_donation: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)

    # Balances
    cash_savings: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    pvd_balance: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    rmf_balance: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    ssf_balance: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    general_save_per_month: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    rmf_per_month: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)
    ssf_per_month: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)

    # Country / tax regime
    tax_country: Mapped[str] = mapped_column(String(5), nullable=False, default="TH")
    employer_deducts_tax: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pvd_withdraw_at_retire: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # Savings strategy
    reinvest_surplus: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    emergency_reserve_months: Mapped[int] = mapped_column(Integer, nullable=False, default=6)
    petty_cash_monthly: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=0)

    # API config
    market_api_provider: Mapped[str] = mapped_column(String(30), nullable=False, default="itick")
    market_api_key: Mapped[str] = mapped_column(Text, nullable=False, default="")

    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class InvestmentAssetModel(Base):
    __tablename__ = "investment_assets"
    __table_args__ = (
        Index("ix_investment_assets_plan", "plan_id", postgresql_where="deleted_at IS NULL"),
        CheckConstraint(
            "asset_type IN ('stock','etf','rmf','ssf','ltf','pvd','bond','gold','reit','crypto','general_savings')",
            name="ck_investment_assets_type",
        ),
        {"schema": "planner"},
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)
    plan_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)

    symbol: Mapped[str] = mapped_column(String(20), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    exchange: Mapped[str] = mapped_column(String(10), nullable=False, default="SET")
    asset_type: Mapped[str] = mapped_column(String(20), nullable=False, default="stock")

    current_price: Mapped[Decimal] = mapped_column(Numeric(15, 4), nullable=False, default=0)
    dividend_per_share: Mapped[Decimal] = mapped_column(Numeric(15, 4), nullable=False, default=0)
    current_shares: Mapped[Decimal] = mapped_column(Numeric(15, 4), nullable=False, default=0)

    dca_shares_per_month: Mapped[Decimal] = mapped_column(Numeric(15, 4), nullable=False, default=0)
    dca_amount_per_month: Mapped[Decimal] = mapped_column(Numeric(15, 4), nullable=False, default=0)
    drip_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    price_growth_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=5)
    dividend_growth_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=3)

    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class GoalModel(Base):
    __tablename__ = "goals"
    __table_args__ = (
        Index("ix_goals_plan", "plan_id", postgresql_where="deleted_at IS NULL"),
        CheckConstraint(
            "goal_type IN ('house','car','education','travel','emergency','custom')",
            name="ck_goals_type",
        ),
        {"schema": "planner"},
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)
    plan_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)

    goal_type: Mapped[str] = mapped_column(String(20), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    target_amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    target_age: Mapped[int] = mapped_column(Integer, nullable=False)
    down_payment_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=100)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class MarketPriceModel(Base):
    __tablename__ = "market_prices"
    __table_args__ = (
        Index("ix_market_prices_symbol", "symbol", "exchange"),
        {"schema": "planner"},
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True)
    symbol: Mapped[str] = mapped_column(String(20), nullable=False)
    exchange: Mapped[str] = mapped_column(String(10), nullable=False, default="SET")
    price: Mapped[Decimal] = mapped_column(Numeric(15, 4), nullable=False)
    dividend_per_share: Mapped[Decimal | None] = mapped_column(Numeric(15, 4), nullable=True)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    provider: Mapped[str] = mapped_column(String(30), nullable=False, default="")
