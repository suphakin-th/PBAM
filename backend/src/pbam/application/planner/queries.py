"""Planner queries: plan details and spending analysis against real transaction data."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from pbam.domain.planner.entities import Goal, InvestmentAsset, LifePlan
from pbam.domain.planner.repositories import (
    IGoalRepository,
    IInvestmentAssetRepository,
    ILifePlanRepository,
)
from pbam.domain.finance.repositories import (
    ITransactionCategoryRepository,
    ITransactionRepository,
)


# ── Data Transfer Objects ──────────────────────────────────────────────────────

@dataclass
class PlanDetail:
    plan: LifePlan
    assets: list[InvestmentAsset]
    goals: list[Goal]


@dataclass
class CategorySpending:
    category_id: UUID | None
    name: str
    color: str | None
    monthly_avg_thb: Decimal
    total_thb: Decimal
    transaction_count: int


@dataclass
class GoalImpact:
    goal_id: UUID
    goal_name: str
    goal_type: str
    target_amount: Decimal
    down_payment_amount: Decimal
    original_months_to_save: int
    adjusted_months_to_save: int
    delay_months: int
    reason: str


@dataclass
class MonthlySpending:
    year_month: str  # "2026-03"
    category_id: UUID | None
    name: str
    color: str | None
    total_thb: Decimal
    count: int


@dataclass
class SpendingAnalysis:
    plan_free_cash_monthly: Decimal
    actual_spending_monthly: Decimal
    gap_monthly: Decimal  # positive = under budget, negative = over budget
    top_expense_categories: list[CategorySpending]
    goal_impacts: list[GoalImpact]
    advice: list[str]
    lookback_months: int
    total_transactions: int
    monthly_breakdown: list[MonthlySpending] = field(default_factory=list)


# ── Queries ────────────────────────────────────────────────────────────────────

async def get_plan_with_details(
    *,
    plan_id: UUID,
    user_id: UUID,
    plan_repo: ILifePlanRepository,
    asset_repo: IInvestmentAssetRepository,
    goal_repo: IGoalRepository,
) -> PlanDetail | None:
    plan = await plan_repo.get_by_id(plan_id, user_id)
    if not plan:
        return None
    assets = await asset_repo.list_by_plan(plan_id, user_id)
    goals = await goal_repo.list_by_plan(plan_id, user_id)
    return PlanDetail(plan=plan, assets=assets, goals=goals)


async def get_spending_analysis(
    *,
    user_id: UUID,
    plan_id: UUID,
    lookback_months: int = 3,
    plan_repo: ILifePlanRepository,
    asset_repo: IInvestmentAssetRepository,
    goal_repo: IGoalRepository,
    transaction_repo: ITransactionRepository,
    category_repo: ITransactionCategoryRepository,
) -> SpendingAnalysis | None:
    """Analyze actual spending vs. plan assumptions and compute goal impact.

    Uses SQL aggregates (SUM/COUNT GROUP BY) instead of fetching all rows.
    This scales to millions of transactions without memory issues.
    """
    plan = await plan_repo.get_by_id(plan_id, user_id)
    if not plan:
        return None

    assets = await asset_repo.list_by_plan(plan_id, user_id)
    goals = await goal_repo.list_by_plan(plan_id, user_id)
    categories = await category_repo.list_tree_by_user(user_id)
    cat_map = {c.id: c for c in categories}

    # ── SQL aggregation (no row fetching) ─────────────────────────────────
    today = date.today()
    date_from = today - timedelta(days=lookback_months * 30)

    # Single SQL: total expense amount
    total_expense = await transaction_repo.sum_expenses(user_id, date_from, today)

    # Single SQL: expenses grouped by category
    agg_rows = await transaction_repo.aggregate_expenses(user_id, date_from, today)
    total_tx = sum(r["count"] for r in agg_rows)

    months = max(1, lookback_months)
    top_categories = [
        CategorySpending(
            category_id=r["category_id"],
            name=(cat_map[r["category_id"]].name if r["category_id"] and r["category_id"] in cat_map else "Uncategorized"),
            color=(cat_map[r["category_id"]].color if r["category_id"] and r["category_id"] in cat_map else None),
            monthly_avg_thb=(r["total_thb"] / months).quantize(Decimal("0.01")),
            total_thb=r["total_thb"],
            transaction_count=r["count"],
        )
        for r in agg_rows
    ][:15]

    # ── Compute plan's expected free cash ─────────────────────────────────
    gross = plan.gross_salary
    pvd_mo = gross * plan.pvd_rate / 100
    tax_yearly = _estimate_tax(plan)
    tax_mo = (tax_yearly / 12).quantize(Decimal("0.01"))
    net_sal = gross - pvd_mo - plan.social_security_monthly - tax_mo
    total_invest_mo = (
        plan.rmf_per_month + plan.ssf_per_month + plan.general_save_per_month
        + sum(a.monthly_cost for a in assets)
        + (plan.insurance_yearly / 12).quantize(Decimal("0.01"))
    )
    plan_free_cash = net_sal + plan.side_income_monthly - total_invest_mo

    actual_monthly = (total_expense / months).quantize(Decimal("0.01"))
    gap = plan_free_cash - actual_monthly

    # Goal impact analysis
    goal_impacts = []
    for goal in goals:
        years_to_goal = max(1, goal.target_age - plan.current_age)
        down_payment = goal.down_payment_amount
        original_months = years_to_goal * 12
        monthly_save_needed = (down_payment / original_months).quantize(Decimal("0.01")) if original_months > 0 else Decimal("0")

        if gap < 0 and plan_free_cash > 0:
            # Overspending reduces available savings
            adjusted_free = max(Decimal("0"), plan_free_cash + gap)
            if adjusted_free > 0:
                adjusted_months = int(down_payment / adjusted_free) if adjusted_free > 0 else 9999
            else:
                adjusted_months = 9999
            delay = adjusted_months - original_months
            reason = f"Overspending by ฿{abs(gap):,.0f}/mo reduces savings capacity"
        else:
            adjusted_months = original_months
            delay = 0
            reason = "On track"

        goal_impacts.append(GoalImpact(
            goal_id=goal.id,
            goal_name=goal.name,
            goal_type=str(goal.goal_type),
            target_amount=goal.target_amount,
            down_payment_amount=down_payment,
            original_months_to_save=original_months,
            adjusted_months_to_save=adjusted_months,
            delay_months=max(0, delay),
            reason=reason,
        ))

    # ── Monthly breakdown (per-month × per-category) ────────────────────────
    monthly_rows = await transaction_repo.aggregate_expenses_by_month(user_id, date_from, today)
    monthly_breakdown = [
        MonthlySpending(
            year_month=r["year_month"],
            category_id=r["category_id"],
            name=(cat_map[r["category_id"]].name if r["category_id"] and r["category_id"] in cat_map else "Uncategorized"),
            color=(cat_map[r["category_id"]].color if r["category_id"] and r["category_id"] in cat_map else None),
            total_thb=r["total_thb"],
            count=r["count"],
        )
        for r in monthly_rows
    ]

    # Generate advice
    advice = _generate_advice(plan_free_cash, actual_monthly, gap, top_categories, goal_impacts)

    return SpendingAnalysis(
        plan_free_cash_monthly=plan_free_cash,
        actual_spending_monthly=actual_monthly,
        gap_monthly=gap,
        top_expense_categories=top_categories,
        goal_impacts=goal_impacts,
        advice=advice,
        lookback_months=lookback_months,
        total_transactions=total_tx,
        monthly_breakdown=monthly_breakdown,
    )


def _estimate_tax(plan: LifePlan) -> Decimal:
    """Comprehensive Thai tax estimation based on 2568 rules.

    Supports tax_country='TH' (full Thai rules) and basic fallback for others.
    """
    if plan.tax_country != "TH":
        return _estimate_tax_generic(plan)

    sal = plan.gross_salary * 12
    side = plan.side_income_monthly * 12
    gross = sal + side

    # ── 1. Expense deductions ──
    salary_expense = min(sal * Decimal("0.5"), Decimal("100000"))
    side_expense = side * Decimal("0.6")

    # ── 2. Personal & family deductions ──
    personal = Decimal("60000")
    spouse = Decimal("60000") if plan.has_spouse_no_income else Decimal("0")
    # Children: first child + pre-2018 children = 30k each
    # children_born_2018_plus = 60k each
    pre_2018_children = max(0, plan.children_count - plan.children_born_2018_plus)
    children_ded = pre_2018_children * Decimal("30000") + plan.children_born_2018_plus * Decimal("60000")
    parent_ded = min(plan.parent_care_count, 4) * Decimal("30000")
    disabled_ded = plan.disabled_care_count * Decimal("60000")

    # ── 3. Insurance deductions ──
    life_ins = min(plan.life_insurance_premium, Decimal("100000"))
    health_ins = min(plan.health_insurance_premium, Decimal("25000"))
    # Life + Health combined cap = 100,000
    ins_combined = min(life_ins + health_ins, Decimal("100000"))
    parent_health = min(plan.parent_health_insurance, Decimal("15000"))
    social_sec = min(plan.social_security_monthly * 12, Decimal("9000"))

    # ── 4. Retirement fund combined cap (500,000) ──
    pvd_ded = plan.gross_salary * (plan.pvd_rate / 100) * 12
    rmf_ded = min(plan.rmf_per_month * 12, gross * Decimal("0.30"))
    pension_ins = min(plan.pension_insurance_yearly, gross * Decimal("0.15"), Decimal("200000"))
    national_sf = min(plan.national_savings_fund, Decimal("30000"))
    retirement_combined = min(
        pvd_ded + rmf_ded + pension_ins + national_sf,
        Decimal("500000"),
    )

    # ── 5. ESG fund (separate cap 300,000) ──
    thai_esg = min(plan.thai_esg_yearly, gross * Decimal("0.30"), Decimal("300000"))

    # ── 6. TISA (2026+, combined cap 800,000 with multiplier) ──
    tisa_actual = min(plan.tisa_yearly, Decimal("800000"))
    if gross <= Decimal("1500000"):
        tisa_ded = tisa_actual * Decimal("1.3")
    else:
        tisa_ded = tisa_actual * Decimal("0.7")

    # ── 7. Other investment ──
    social_ent = min(plan.social_enterprise_invest, Decimal("100000"))

    # ── 8. Government measures ──
    housing = min(plan.housing_loan_interest, Decimal("100000"))
    e_receipt = min(plan.e_receipt, Decimal("50000"))
    travel = min(plan.travel_deduct, Decimal("30000"))

    # ── 9. Donations (computed after other deductions) ──
    political = min(plan.political_donation, Decimal("10000"))
    # Hospital donation = 2x actual
    hospital = plan.hospital_donation * 2

    # Sum all deductions except general & hospital donation (% based)
    ded_before_donation = (
        salary_expense + side_expense
        + personal + spouse + children_ded + parent_ded + disabled_ded
        + ins_combined + parent_health + social_sec
        + retirement_combined + thai_esg + tisa_ded + social_ent
        + housing + e_receipt + travel
        + political
    )

    net_for_donation_cap = max(Decimal("0"), gross - ded_before_donation)
    donation_cap = net_for_donation_cap * Decimal("0.10")
    general_don = min(plan.donation, donation_cap)
    hospital_don = min(hospital, donation_cap)

    total_deductions = ded_before_donation + general_don + hospital_don
    net = max(Decimal("0"), gross - total_deductions)

    return _apply_thai_brackets(net)


def _apply_thai_brackets(net: Decimal) -> Decimal:
    """Apply Thai progressive tax brackets to net taxable income."""
    brackets = [
        (Decimal("150000"), Decimal("0")),
        (Decimal("300000"), Decimal("0.05")),
        (Decimal("500000"), Decimal("0.10")),
        (Decimal("750000"), Decimal("0.15")),
        (Decimal("1000000"), Decimal("0.20")),
        (Decimal("2000000"), Decimal("0.25")),
        (Decimal("5000000"), Decimal("0.30")),
        (Decimal("999999999999"), Decimal("0.35")),
    ]
    tax = Decimal("0")
    prev = Decimal("0")
    for limit, rate in brackets:
        taxable = max(Decimal("0"), min(net, limit) - prev)
        tax += taxable * rate
        prev = limit
        if net <= limit:
            break
    return max(Decimal("0"), tax)


def _estimate_tax_generic(plan: LifePlan) -> Decimal:
    """Simple flat-rate tax estimation for non-Thai countries."""
    sal = plan.gross_salary * 12
    side = plan.side_income_monthly * 12
    gross = sal + side
    # Use a simple 20% effective rate as default for other countries
    return (gross * Decimal("0.20")).quantize(Decimal("0.01"))


def _generate_advice(
    plan_free: Decimal,
    actual: Decimal,
    gap: Decimal,
    categories: list[CategorySpending],
    goals: list[GoalImpact],
) -> list[str]:
    advice = []

    if gap < 0:
        advice.append(
            f"You're spending ฿{abs(gap):,.0f}/mo more than your plan allows. "
            f"Budget: ฿{plan_free:,.0f}/mo, Actual: ฿{actual:,.0f}/mo."
        )
    elif gap > 0:
        advice.append(
            f"You're ฿{gap:,.0f}/mo under budget — well done! "
            f"Consider putting the surplus into investments."
        )

    # Top 3 spending categories
    if categories:
        top3 = categories[:3]
        for cat in top3:
            if cat.monthly_avg_thb > plan_free * Decimal("0.3") and plan_free > 0:
                advice.append(
                    f"'{cat.name}' averages ฿{cat.monthly_avg_thb:,.0f}/mo "
                    f"({(cat.monthly_avg_thb / plan_free * 100).quantize(Decimal('1'))}% of budget). "
                    f"Consider reducing this category."
                )

    # Goal delays
    for gi in goals:
        if gi.delay_months > 0:
            delay_years = gi.delay_months / 12
            advice.append(
                f"Your '{gi.goal_name}' goal may be delayed by ~{gi.delay_months} months "
                f"({delay_years:.1f} years). {gi.reason}."
            )

    if not advice:
        advice.append("Your spending is aligned with your plan. Keep it up!")

    return advice
