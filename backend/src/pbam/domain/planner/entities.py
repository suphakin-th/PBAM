"""Domain entities for the Planner bounded context."""
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID


class AssetType(StrEnum):
    STOCK = "stock"
    ETF = "etf"
    RMF = "rmf"
    SSF = "ssf"
    LTF = "ltf"
    PVD = "pvd"
    BOND = "bond"
    GOLD = "gold"
    REIT = "reit"
    CRYPTO = "crypto"
    GENERAL_SAVINGS = "general_savings"


class GoalType(StrEnum):
    HOUSE = "house"
    CAR = "car"
    EDUCATION = "education"
    TRAVEL = "travel"
    EMERGENCY = "emergency"
    CUSTOM = "custom"


@dataclass
class LifePlan:
    """A user's long-term financial life plan."""
    id: UUID
    user_id: UUID
    name: str

    # Personal
    current_age: int
    retire_age: int
    end_age: int

    # Income
    gross_salary: Decimal
    side_income_monthly: Decimal
    pvd_rate: Decimal  # percentage 0–100
    pvd_employer_rate: Decimal
    social_security_monthly: Decimal
    insurance_yearly: Decimal

    # Growth assumptions (percentages)
    salary_growth_pct: Decimal
    side_income_growth_pct: Decimal
    inflation_pct: Decimal
    invest_return_work_pct: Decimal
    invest_return_retire_pct: Decimal

    # Retirement
    retire_spend_monthly: Decimal

    # Tax deductions — personal & family
    has_spouse_no_income: bool = False
    children_count: int = 0
    children_born_2018_plus: int = 0  # subset born after 2018, 60k each
    parent_care_count: int = 0  # parents aged 60+, 30k each, max 4
    disabled_care_count: int = 0  # 60k each

    # Tax deductions — insurance & investment
    life_insurance_premium: Decimal = Decimal("0")  # max 100,000
    health_insurance_premium: Decimal = Decimal("0")  # max 25,000
    parent_health_insurance: Decimal = Decimal("0")  # max 15,000
    pension_insurance_yearly: Decimal = Decimal("0")  # max 15% income, cap 200,000
    thai_esg_yearly: Decimal = Decimal("0")  # max 30% income, cap 300,000
    national_savings_fund: Decimal = Decimal("0")  # max 30,000
    social_enterprise_invest: Decimal = Decimal("0")  # max 100,000
    tisa_yearly: Decimal = Decimal("0")  # TISA account (2026+), combined cap 800k

    # Tax deductions — government measures
    housing_loan_interest: Decimal = Decimal("0")  # max 100,000
    e_receipt: Decimal = Decimal("0")  # max 50,000
    travel_deduct: Decimal = Decimal("0")  # max 30,000

    # Tax deductions — donations
    donation: Decimal = Decimal("0")  # general, max 10% net income
    hospital_donation: Decimal = Decimal("0")  # 2x deduction
    political_donation: Decimal = Decimal("0")  # max 10,000

    # Balances (current snapshot)
    cash_savings: Decimal = Decimal("0")
    pvd_balance: Decimal = Decimal("0")
    rmf_balance: Decimal = Decimal("0")
    ssf_balance: Decimal = Decimal("0")
    general_save_per_month: Decimal = Decimal("0")
    rmf_per_month: Decimal = Decimal("0")
    ssf_per_month: Decimal = Decimal("0")

    # Country / tax regime
    tax_country: str = "TH"  # TH, US, SG, etc.
    employer_deducts_tax: bool = False  # company withholds tax from salary
    pvd_withdraw_at_retire: bool = True  # lump-sum PVD into savings at retirement

    # Savings strategy
    reinvest_surplus: bool = False  # auto re-invest leftover free cash into stocks
    emergency_reserve_months: int = 6  # keep N months of expenses as emergency cash
    petty_cash_monthly: Decimal = Decimal("0")  # fixed monthly cash to keep aside

    # Market API config
    market_api_provider: str = "itick"
    market_api_key: str = ""

    is_active: bool = True
    created_at: datetime = field(default_factory=datetime.utcnow)
    updated_at: datetime = field(default_factory=datetime.utcnow)
    deleted_at: datetime | None = None

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None

    def soft_delete(self) -> None:
        self.deleted_at = datetime.utcnow()
        self.is_active = False


@dataclass
class InvestmentAsset:
    """A stock, fund, or other investment asset tracked in a plan."""
    id: UUID
    user_id: UUID
    plan_id: UUID

    symbol: str
    name: str
    exchange: str = "SET"
    asset_type: AssetType = AssetType.STOCK

    current_price: Decimal = Decimal("0")
    dividend_per_share: Decimal = Decimal("0")
    current_shares: Decimal = Decimal("0")

    # DCA config — either shares per month or amount per month
    dca_shares_per_month: Decimal = Decimal("0")
    dca_amount_per_month: Decimal = Decimal("0")
    drip_enabled: bool = True  # reinvest dividends

    # Growth assumptions
    price_growth_pct: Decimal = Decimal("5")
    dividend_growth_pct: Decimal = Decimal("3")

    sort_order: int = 0
    created_at: datetime = field(default_factory=datetime.utcnow)
    updated_at: datetime = field(default_factory=datetime.utcnow)
    deleted_at: datetime | None = None

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None

    @property
    def dividend_yield(self) -> Decimal:
        if self.current_price <= 0:
            return Decimal("0")
        return (self.dividend_per_share / self.current_price * 100).quantize(Decimal("0.01"))

    @property
    def monthly_cost(self) -> Decimal:
        """Monthly cost of DCA in THB."""
        if self.dca_amount_per_month > 0:
            return self.dca_amount_per_month
        return self.dca_shares_per_month * self.current_price

    def soft_delete(self) -> None:
        self.deleted_at = datetime.utcnow()


@dataclass
class Goal:
    """A financial goal (house, car, education, etc.)."""
    id: UUID
    user_id: UUID
    plan_id: UUID

    goal_type: GoalType
    name: str
    target_amount: Decimal
    target_age: int
    down_payment_pct: Decimal = Decimal("100")  # 0–100
    notes: str = ""

    created_at: datetime = field(default_factory=datetime.utcnow)
    updated_at: datetime = field(default_factory=datetime.utcnow)
    deleted_at: datetime | None = None

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None

    @property
    def down_payment_amount(self) -> Decimal:
        return (self.target_amount * self.down_payment_pct / 100).quantize(Decimal("0.01"))

    @property
    def loan_amount(self) -> Decimal:
        return self.target_amount - self.down_payment_amount

    def soft_delete(self) -> None:
        self.deleted_at = datetime.utcnow()


@dataclass
class MarketPrice:
    """Cached market price for a stock symbol."""
    id: UUID
    symbol: str
    exchange: str
    price: Decimal
    dividend_per_share: Decimal | None = None
    fetched_at: datetime = field(default_factory=datetime.utcnow)
    provider: str = ""
