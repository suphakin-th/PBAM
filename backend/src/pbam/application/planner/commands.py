"""Planner use-case commands: life plans, investment assets, goals."""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID, uuid4

from pbam.domain.planner.entities import (
    AssetType,
    Goal,
    GoalType,
    InvestmentAsset,
    LifePlan,
)
from pbam.domain.planner.repositories import (
    IGoalRepository,
    IInvestmentAssetRepository,
    ILifePlanRepository,
)


class PlannerError(Exception):
    pass


class NotFoundError(PlannerError):
    pass


class PlannerPermissionError(PlannerError):
    pass


# ── Life Plans ─────────────────────────────────────────────────────────────────

async def create_life_plan(
    *,
    user_id: UUID,
    name: str,
    current_age: int,
    retire_age: int,
    end_age: int,
    gross_salary: Decimal,
    side_income_monthly: Decimal = Decimal("0"),
    pvd_rate: Decimal = Decimal("0"),
    pvd_employer_rate: Decimal = Decimal("0"),
    social_security_monthly: Decimal = Decimal("875"),
    insurance_yearly: Decimal = Decimal("0"),
    salary_growth_pct: Decimal = Decimal("5"),
    side_income_growth_pct: Decimal = Decimal("3"),
    inflation_pct: Decimal = Decimal("3"),
    invest_return_work_pct: Decimal = Decimal("7"),
    invest_return_retire_pct: Decimal = Decimal("4"),
    retire_spend_monthly: Decimal = Decimal("50000"),
    e_receipt: Decimal = Decimal("0"),
    travel_deduct: Decimal = Decimal("0"),
    donation: Decimal = Decimal("0"),
    cash_savings: Decimal = Decimal("0"),
    pvd_balance: Decimal = Decimal("0"),
    rmf_balance: Decimal = Decimal("0"),
    ssf_balance: Decimal = Decimal("0"),
    general_save_per_month: Decimal = Decimal("0"),
    rmf_per_month: Decimal = Decimal("0"),
    ssf_per_month: Decimal = Decimal("0"),
    market_api_provider: str = "itick",
    market_api_key: str = "",
    repo: ILifePlanRepository,
) -> LifePlan:
    plan = LifePlan(
        id=uuid4(),
        user_id=user_id,
        name=name,
        current_age=current_age,
        retire_age=retire_age,
        end_age=end_age,
        gross_salary=gross_salary,
        side_income_monthly=side_income_monthly,
        pvd_rate=pvd_rate,
        pvd_employer_rate=pvd_employer_rate,
        social_security_monthly=social_security_monthly,
        insurance_yearly=insurance_yearly,
        salary_growth_pct=salary_growth_pct,
        side_income_growth_pct=side_income_growth_pct,
        inflation_pct=inflation_pct,
        invest_return_work_pct=invest_return_work_pct,
        invest_return_retire_pct=invest_return_retire_pct,
        retire_spend_monthly=retire_spend_monthly,
        e_receipt=e_receipt,
        travel_deduct=travel_deduct,
        donation=donation,
        cash_savings=cash_savings,
        pvd_balance=pvd_balance,
        rmf_balance=rmf_balance,
        ssf_balance=ssf_balance,
        general_save_per_month=general_save_per_month,
        rmf_per_month=rmf_per_month,
        ssf_per_month=ssf_per_month,
        market_api_provider=market_api_provider,
        market_api_key=market_api_key,
    )
    return await repo.save(plan)


async def update_life_plan(
    *,
    plan_id: UUID,
    user_id: UUID,
    repo: ILifePlanRepository,
    **updates,
) -> LifePlan:
    plan = await repo.get_by_id(plan_id, user_id)
    if not plan:
        raise NotFoundError(f"Plan {plan_id} not found")

    for key, value in updates.items():
        if hasattr(plan, key) and value is not None:
            setattr(plan, key, value)
    plan.updated_at = datetime.now(timezone.utc)
    return await repo.save(plan)


async def delete_life_plan(
    *,
    plan_id: UUID,
    user_id: UUID,
    repo: ILifePlanRepository,
) -> None:
    await repo.delete(plan_id, user_id)


# ── Investment Assets ──────────────────────────────────────────────────────────

async def create_investment_asset(
    *,
    user_id: UUID,
    plan_id: UUID,
    symbol: str,
    name: str,
    exchange: str = "SET",
    asset_type: str = "stock",
    current_price: Decimal = Decimal("0"),
    dividend_per_share: Decimal = Decimal("0"),
    current_shares: Decimal = Decimal("0"),
    dca_shares_per_month: Decimal = Decimal("0"),
    dca_amount_per_month: Decimal = Decimal("0"),
    drip_enabled: bool = True,
    price_growth_pct: Decimal = Decimal("5"),
    dividend_growth_pct: Decimal = Decimal("3"),
    sort_order: int = 0,
    repo: IInvestmentAssetRepository,
) -> InvestmentAsset:
    asset = InvestmentAsset(
        id=uuid4(),
        user_id=user_id,
        plan_id=plan_id,
        symbol=symbol.upper(),
        name=name,
        exchange=exchange.upper(),
        asset_type=AssetType(asset_type),
        current_price=current_price,
        dividend_per_share=dividend_per_share,
        current_shares=current_shares,
        dca_shares_per_month=dca_shares_per_month,
        dca_amount_per_month=dca_amount_per_month,
        drip_enabled=drip_enabled,
        price_growth_pct=price_growth_pct,
        dividend_growth_pct=dividend_growth_pct,
        sort_order=sort_order,
    )
    return await repo.save(asset)


async def update_investment_asset(
    *,
    asset_id: UUID,
    user_id: UUID,
    repo: IInvestmentAssetRepository,
    **updates,
) -> InvestmentAsset:
    asset = await repo.get_by_id(asset_id, user_id)
    if not asset:
        raise NotFoundError(f"Asset {asset_id} not found")

    for key, value in updates.items():
        if key == "asset_type" and value is not None:
            setattr(asset, key, AssetType(value))
        elif hasattr(asset, key) and value is not None:
            setattr(asset, key, value)
    asset.updated_at = datetime.now(timezone.utc)
    return await repo.save(asset)


async def delete_investment_asset(
    *,
    asset_id: UUID,
    user_id: UUID,
    repo: IInvestmentAssetRepository,
) -> None:
    await repo.delete(asset_id, user_id)


# ── Goals ──────────────────────────────────────────────────────────────────────

async def create_goal(
    *,
    user_id: UUID,
    plan_id: UUID,
    goal_type: str,
    name: str,
    target_amount: Decimal,
    target_age: int,
    down_payment_pct: Decimal = Decimal("100"),
    notes: str = "",
    repo: IGoalRepository,
) -> Goal:
    goal = Goal(
        id=uuid4(),
        user_id=user_id,
        plan_id=plan_id,
        goal_type=GoalType(goal_type),
        name=name,
        target_amount=target_amount,
        target_age=target_age,
        down_payment_pct=down_payment_pct,
        notes=notes,
    )
    return await repo.save(goal)


async def update_goal(
    *,
    goal_id: UUID,
    user_id: UUID,
    repo: IGoalRepository,
    **updates,
) -> Goal:
    goal = await repo.get_by_id(goal_id, user_id)
    if not goal:
        raise NotFoundError(f"Goal {goal_id} not found")

    for key, value in updates.items():
        if key == "goal_type" and value is not None:
            setattr(goal, key, GoalType(value))
        elif hasattr(goal, key) and value is not None:
            setattr(goal, key, value)
    goal.updated_at = datetime.now(timezone.utc)
    return await repo.save(goal)


async def delete_goal(
    *,
    goal_id: UUID,
    user_id: UUID,
    repo: IGoalRepository,
) -> None:
    await repo.delete(goal_id, user_id)
