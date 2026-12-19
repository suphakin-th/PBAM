"""Pydantic v2 schemas for planner endpoints."""
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


# ── Life Plans ─────────────────────────────────────────────────────────────────

class LifePlanCreate(BaseModel):
    name: str
    current_age: int
    retire_age: int
    end_age: int
    gross_salary: Decimal
    side_income_monthly: Decimal = Decimal("0")
    pvd_rate: Decimal = Decimal("0")
    pvd_employer_rate: Decimal = Decimal("0")
    social_security_monthly: Decimal = Decimal("875")
    insurance_yearly: Decimal = Decimal("0")
    salary_growth_pct: Decimal = Decimal("5")
    side_income_growth_pct: Decimal = Decimal("3")
    inflation_pct: Decimal = Decimal("3")
    invest_return_work_pct: Decimal = Decimal("7")
    invest_return_retire_pct: Decimal = Decimal("4")
    retire_spend_monthly: Decimal = Decimal("50000")
    # Tax deductions — personal & family
    has_spouse_no_income: bool = False
    children_count: int = 0
    children_born_2018_plus: int = 0
    parent_care_count: int = 0
    disabled_care_count: int = 0
    # Tax deductions — insurance & investment
    life_insurance_premium: Decimal = Decimal("0")
    health_insurance_premium: Decimal = Decimal("0")
    parent_health_insurance: Decimal = Decimal("0")
    pension_insurance_yearly: Decimal = Decimal("0")
    thai_esg_yearly: Decimal = Decimal("0")
    national_savings_fund: Decimal = Decimal("0")
    social_enterprise_invest: Decimal = Decimal("0")
    tisa_yearly: Decimal = Decimal("0")
    # Tax deductions — government measures
    housing_loan_interest: Decimal = Decimal("0")
    e_receipt: Decimal = Decimal("0")
    travel_deduct: Decimal = Decimal("0")
    # Tax deductions — donations
    donation: Decimal = Decimal("0")
    hospital_donation: Decimal = Decimal("0")
    political_donation: Decimal = Decimal("0")
    # Country
    tax_country: str = "TH"
    employer_deducts_tax: bool = False
    pvd_withdraw_at_retire: bool = True
    reinvest_surplus: bool = False
    emergency_reserve_months: int = 6
    petty_cash_monthly: Decimal = Decimal("0")
    # Balances
    cash_savings: Decimal = Decimal("0")
    pvd_balance: Decimal = Decimal("0")
    rmf_balance: Decimal = Decimal("0")
    ssf_balance: Decimal = Decimal("0")
    general_save_per_month: Decimal = Decimal("0")
    rmf_per_month: Decimal = Decimal("0")
    ssf_per_month: Decimal = Decimal("0")
    market_api_provider: str = "itick"
    market_api_key: str = ""


class LifePlanUpdate(BaseModel):
    name: str | None = None
    current_age: int | None = None
    retire_age: int | None = None
    end_age: int | None = None
    gross_salary: Decimal | None = None
    side_income_monthly: Decimal | None = None
    pvd_rate: Decimal | None = None
    pvd_employer_rate: Decimal | None = None
    social_security_monthly: Decimal | None = None
    insurance_yearly: Decimal | None = None
    salary_growth_pct: Decimal | None = None
    side_income_growth_pct: Decimal | None = None
    inflation_pct: Decimal | None = None
    invest_return_work_pct: Decimal | None = None
    invest_return_retire_pct: Decimal | None = None
    retire_spend_monthly: Decimal | None = None
    has_spouse_no_income: bool | None = None
    children_count: int | None = None
    children_born_2018_plus: int | None = None
    parent_care_count: int | None = None
    disabled_care_count: int | None = None
    life_insurance_premium: Decimal | None = None
    health_insurance_premium: Decimal | None = None
    parent_health_insurance: Decimal | None = None
    pension_insurance_yearly: Decimal | None = None
    thai_esg_yearly: Decimal | None = None
    national_savings_fund: Decimal | None = None
    social_enterprise_invest: Decimal | None = None
    tisa_yearly: Decimal | None = None
    housing_loan_interest: Decimal | None = None
    e_receipt: Decimal | None = None
    travel_deduct: Decimal | None = None
    donation: Decimal | None = None
    hospital_donation: Decimal | None = None
    political_donation: Decimal | None = None
    tax_country: str | None = None
    employer_deducts_tax: bool | None = None
    pvd_withdraw_at_retire: bool | None = None
    reinvest_surplus: bool | None = None
    emergency_reserve_months: int | None = None
    petty_cash_monthly: Decimal | None = None
    cash_savings: Decimal | None = None
    pvd_balance: Decimal | None = None
    rmf_balance: Decimal | None = None
    ssf_balance: Decimal | None = None
    general_save_per_month: Decimal | None = None
    rmf_per_month: Decimal | None = None
    ssf_per_month: Decimal | None = None
    market_api_provider: str | None = None
    market_api_key: str | None = None


class LifePlanResponse(BaseModel):
    id: UUID
    name: str
    current_age: int
    retire_age: int
    end_age: int
    gross_salary: Decimal
    side_income_monthly: Decimal
    pvd_rate: Decimal
    pvd_employer_rate: Decimal
    social_security_monthly: Decimal
    insurance_yearly: Decimal
    salary_growth_pct: Decimal
    side_income_growth_pct: Decimal
    inflation_pct: Decimal
    invest_return_work_pct: Decimal
    invest_return_retire_pct: Decimal
    retire_spend_monthly: Decimal
    # Tax deductions
    has_spouse_no_income: bool
    children_count: int
    children_born_2018_plus: int
    parent_care_count: int
    disabled_care_count: int
    life_insurance_premium: Decimal
    health_insurance_premium: Decimal
    parent_health_insurance: Decimal
    pension_insurance_yearly: Decimal
    thai_esg_yearly: Decimal
    national_savings_fund: Decimal
    social_enterprise_invest: Decimal
    tisa_yearly: Decimal
    housing_loan_interest: Decimal
    e_receipt: Decimal
    travel_deduct: Decimal
    donation: Decimal
    hospital_donation: Decimal
    political_donation: Decimal
    tax_country: str
    employer_deducts_tax: bool
    pvd_withdraw_at_retire: bool
    reinvest_surplus: bool
    emergency_reserve_months: int
    petty_cash_monthly: Decimal
    # Balances
    cash_savings: Decimal
    pvd_balance: Decimal
    rmf_balance: Decimal
    ssf_balance: Decimal
    general_save_per_month: Decimal
    rmf_per_month: Decimal
    ssf_per_month: Decimal
    market_api_provider: str
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Investment Assets ──────────────────────────────────────────────────────────

class InvestmentAssetCreate(BaseModel):
    symbol: str
    name: str
    exchange: str = "SET"
    asset_type: str = "stock"
    current_price: Decimal = Decimal("0")
    dividend_per_share: Decimal = Decimal("0")
    current_shares: Decimal = Decimal("0")
    dca_shares_per_month: Decimal = Decimal("0")
    dca_amount_per_month: Decimal = Decimal("0")
    drip_enabled: bool = True
    price_growth_pct: Decimal = Decimal("5")
    dividend_growth_pct: Decimal = Decimal("3")
    sort_order: int = 0


class InvestmentAssetUpdate(BaseModel):
    symbol: str | None = None
    name: str | None = None
    exchange: str | None = None
    asset_type: str | None = None
    current_price: Decimal | None = None
    dividend_per_share: Decimal | None = None
    current_shares: Decimal | None = None
    dca_shares_per_month: Decimal | None = None
    dca_amount_per_month: Decimal | None = None
    drip_enabled: bool | None = None
    price_growth_pct: Decimal | None = None
    dividend_growth_pct: Decimal | None = None
    sort_order: int | None = None


class InvestmentAssetResponse(BaseModel):
    id: UUID
    plan_id: UUID
    symbol: str
    name: str
    exchange: str
    asset_type: str
    current_price: Decimal
    dividend_per_share: Decimal
    current_shares: Decimal
    dca_shares_per_month: Decimal
    dca_amount_per_month: Decimal
    drip_enabled: bool
    price_growth_pct: Decimal
    dividend_growth_pct: Decimal
    sort_order: int
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Goals ──────────────────────────────────────────────────────────────────────

class GoalCreate(BaseModel):
    goal_type: str
    name: str
    target_amount: Decimal
    target_age: int
    down_payment_pct: Decimal = Decimal("100")
    notes: str = ""


class GoalUpdate(BaseModel):
    goal_type: str | None = None
    name: str | None = None
    target_amount: Decimal | None = None
    target_age: int | None = None
    down_payment_pct: Decimal | None = None
    notes: str | None = None


class GoalResponse(BaseModel):
    id: UUID
    plan_id: UUID
    goal_type: str
    name: str
    target_amount: Decimal
    target_age: int
    down_payment_pct: Decimal
    notes: str
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Plan Detail (nested) ──────────────────────────────────────────────────────

class PlanDetailResponse(BaseModel):
    plan: LifePlanResponse
    assets: list[InvestmentAssetResponse]
    goals: list[GoalResponse]


# ── Spending Analysis ─────────────────────────────────────────────────────────

class CategorySpendingResponse(BaseModel):
    category_id: UUID | None
    name: str
    color: str | None
    monthly_avg_thb: Decimal
    total_thb: Decimal
    transaction_count: int


class GoalImpactResponse(BaseModel):
    goal_id: UUID
    goal_name: str
    goal_type: str
    target_amount: Decimal
    down_payment_amount: Decimal
    original_months_to_save: int
    adjusted_months_to_save: int
    delay_months: int
    reason: str


class MonthlySpendingResponse(BaseModel):
    year_month: str
    category_id: UUID | None
    name: str
    color: str | None
    total_thb: Decimal
    count: int


class SpendingAnalysisResponse(BaseModel):
    plan_free_cash_monthly: Decimal
    actual_spending_monthly: Decimal
    gap_monthly: Decimal
    top_expense_categories: list[CategorySpendingResponse]
    goal_impacts: list[GoalImpactResponse]
    advice: list[str]
    lookback_months: int
    total_transactions: int
    monthly_breakdown: list[MonthlySpendingResponse] = []


# ── Market Prices ─────────────────────────────────────────────────────────────

class MarketPriceRequest(BaseModel):
    symbols: list[str]
    exchange: str = "SET"
    provider: str = "yfinance"
    api_key: str = ""


class MarketPriceResponse(BaseModel):
    symbol: str
    exchange: str
    price: Decimal
    dividend_per_share: Decimal | None
    fetched_at: datetime
    provider: str


class SymbolLookupResponse(BaseModel):
    symbol: str
    name: str
    exchange: str
    price: Decimal
    dividend_per_share: Decimal | None
    currency: str | None = None
    sector: str | None = None
