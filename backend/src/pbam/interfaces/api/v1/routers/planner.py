"""Planner router: life plans, investment assets, goals, market prices, spending analysis."""
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from pbam.interfaces.api.v1.schemas.planner import (
    CategorySpendingResponse,
    GoalCreate,
    GoalImpactResponse,
    GoalResponse,
    GoalUpdate,
    InvestmentAssetCreate,
    InvestmentAssetResponse,
    InvestmentAssetUpdate,
    LifePlanCreate,
    LifePlanResponse,
    LifePlanUpdate,
    MarketPriceRequest,
    MarketPriceResponse,
    PlanDetailResponse,
    SpendingAnalysisResponse,
    SymbolLookupResponse,
)
from pbam.interfaces.dependencies import CurrentUserId, Facade

router = APIRouter(prefix="/planner", tags=["planner"])


# ── Life Plans ─────────────────────────────────────────────────────────────────

@router.post("/plans", response_model=LifePlanResponse, status_code=status.HTTP_201_CREATED)
async def create_plan(body: LifePlanCreate, facade: Facade, uid: CurrentUserId):
    plan = await facade.create_life_plan(user_id=uid, **body.model_dump())
    return _plan_resp(plan)


@router.get("/plans", response_model=list[LifePlanResponse])
async def list_plans(facade: Facade, uid: CurrentUserId):
    plans = await facade.list_life_plans(uid)
    return [_plan_resp(p) for p in plans]


@router.get("/plans/{plan_id}", response_model=PlanDetailResponse)
async def get_plan_detail(plan_id: str, facade: Facade, uid: CurrentUserId):

    detail = await facade.get_plan_detail(UUID(plan_id), uid)
    if not detail:
        raise HTTPException(status_code=404, detail="Plan not found")
    return PlanDetailResponse(
        plan=_plan_resp(detail.plan),
        assets=[_asset_resp(a) for a in detail.assets],
        goals=[_goal_resp(g) for g in detail.goals],
    )


@router.patch("/plans/{plan_id}", response_model=LifePlanResponse)
async def update_plan(plan_id: str, body: LifePlanUpdate, facade: Facade, uid: CurrentUserId):

    updates = body.model_dump(exclude_none=True)
    plan = await facade.update_life_plan(plan_id=UUID(plan_id), user_id=uid, **updates)
    return _plan_resp(plan)


@router.delete("/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_plan(plan_id: str, facade: Facade, uid: CurrentUserId):

    await facade.delete_life_plan(plan_id=UUID(plan_id), user_id=uid)


# ── Investment Assets ──────────────────────────────────────────────────────────

@router.post("/plans/{plan_id}/assets", response_model=InvestmentAssetResponse, status_code=status.HTTP_201_CREATED)
async def create_asset(plan_id: str, body: InvestmentAssetCreate, facade: Facade, uid: CurrentUserId):

    asset = await facade.create_investment_asset(user_id=uid, plan_id=UUID(plan_id), **body.model_dump())
    return _asset_resp(asset)


@router.patch("/plans/{plan_id}/assets/{asset_id}", response_model=InvestmentAssetResponse)
async def update_asset(plan_id: str, asset_id: str, body: InvestmentAssetUpdate, facade: Facade, uid: CurrentUserId):

    updates = body.model_dump(exclude_none=True)
    asset = await facade.update_investment_asset(asset_id=UUID(asset_id), user_id=uid, **updates)
    return _asset_resp(asset)


@router.delete("/plans/{plan_id}/assets/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_asset(plan_id: str, asset_id: str, facade: Facade, uid: CurrentUserId):

    await facade.delete_investment_asset(asset_id=UUID(asset_id), user_id=uid)


# ── Goals ──────────────────────────────────────────────────────────────────────

@router.post("/plans/{plan_id}/goals", response_model=GoalResponse, status_code=status.HTTP_201_CREATED)
async def create_goal(plan_id: str, body: GoalCreate, facade: Facade, uid: CurrentUserId):

    goal = await facade.create_goal(user_id=uid, plan_id=UUID(plan_id), **body.model_dump())
    return _goal_resp(goal)


@router.patch("/plans/{plan_id}/goals/{goal_id}", response_model=GoalResponse)
async def update_goal(plan_id: str, goal_id: str, body: GoalUpdate, facade: Facade, uid: CurrentUserId):

    updates = body.model_dump(exclude_none=True)
    goal = await facade.update_goal(goal_id=UUID(goal_id), user_id=uid, **updates)
    return _goal_resp(goal)


@router.delete("/plans/{plan_id}/goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_goal(plan_id: str, goal_id: str, facade: Facade, uid: CurrentUserId):

    await facade.delete_goal(goal_id=UUID(goal_id), user_id=uid)


# ── Spending Analysis ─────────────────────────────────────────────────────────

@router.get("/plans/{plan_id}/analysis", response_model=SpendingAnalysisResponse)
async def get_analysis(
    plan_id: str,
    facade: Facade,
    uid: CurrentUserId,
    lookback_months: Annotated[int, Query(ge=1, le=24)] = 3,
):

    analysis = await facade.get_spending_analysis(
        user_id=uid, plan_id=UUID(plan_id), lookback_months=lookback_months,
    )
    if not analysis:
        raise HTTPException(status_code=404, detail="Plan not found")
    return SpendingAnalysisResponse(
        plan_free_cash_monthly=analysis.plan_free_cash_monthly,
        actual_spending_monthly=analysis.actual_spending_monthly,
        gap_monthly=analysis.gap_monthly,
        top_expense_categories=[
            CategorySpendingResponse(
                category_id=c.category_id, name=c.name, color=c.color,
                monthly_avg_thb=c.monthly_avg_thb, total_thb=c.total_thb,
                transaction_count=c.transaction_count,
            ) for c in analysis.top_expense_categories
        ],
        goal_impacts=[
            GoalImpactResponse(
                goal_id=gi.goal_id, goal_name=gi.goal_name, goal_type=gi.goal_type,
                target_amount=gi.target_amount, down_payment_amount=gi.down_payment_amount,
                original_months_to_save=gi.original_months_to_save,
                adjusted_months_to_save=gi.adjusted_months_to_save,
                delay_months=gi.delay_months, reason=gi.reason,
            ) for gi in analysis.goal_impacts
        ],
        advice=analysis.advice,
        lookback_months=analysis.lookback_months,
        total_transactions=analysis.total_transactions,
    )


# ── Market Prices ─────────────────────────────────────────────────────────────

@router.post("/market-prices", response_model=list[MarketPriceResponse])
async def fetch_prices(body: MarketPriceRequest, facade: Facade, uid: CurrentUserId):
    prices = await facade.fetch_market_prices(
        symbols=body.symbols, exchange=body.exchange,
        provider=body.provider, api_key=body.api_key,
    )
    return [
        MarketPriceResponse(
            symbol=p.symbol, exchange=p.exchange, price=p.price,
            dividend_per_share=p.dividend_per_share,
            fetched_at=p.fetched_at, provider=p.provider,
        ) for p in prices
    ]


@router.get("/market-prices/{symbol}", response_model=MarketPriceResponse | None)
async def get_cached_price(symbol: str, facade: Facade, uid: CurrentUserId, exchange: str = "SET"):
    price = await facade.get_cached_price(symbol.upper(), exchange)
    if not price:
        return None
    return MarketPriceResponse(
        symbol=price.symbol, exchange=price.exchange, price=price.price,
        dividend_per_share=price.dividend_per_share,
        fetched_at=price.fetched_at, provider=price.provider,
    )


@router.get("/symbol-lookup/{symbol}", response_model=SymbolLookupResponse | None)
async def lookup_symbol(symbol: str, uid: CurrentUserId, exchange: str = "SET"):
    """Look up a stock/fund symbol via yfinance — returns name, price, dividend, sector."""
    from pbam.application.planner.market_service import lookup_symbol as _lookup

    result = await _lookup(symbol.upper(), exchange)
    if not result:
        return None
    return SymbolLookupResponse(**result)


# ── Response helpers ──────────────────────────────────────────────────────────

def _plan_resp(p):
    return LifePlanResponse(
        id=p.id, name=p.name,
        current_age=p.current_age, retire_age=p.retire_age, end_age=p.end_age,
        gross_salary=p.gross_salary, side_income_monthly=p.side_income_monthly,
        pvd_rate=p.pvd_rate, pvd_employer_rate=p.pvd_employer_rate,
        social_security_monthly=p.social_security_monthly,
        insurance_yearly=p.insurance_yearly,
        salary_growth_pct=p.salary_growth_pct,
        side_income_growth_pct=p.side_income_growth_pct,
        inflation_pct=p.inflation_pct,
        invest_return_work_pct=p.invest_return_work_pct,
        invest_return_retire_pct=p.invest_return_retire_pct,
        retire_spend_monthly=p.retire_spend_monthly,
        # Tax deductions
        has_spouse_no_income=p.has_spouse_no_income,
        children_count=p.children_count,
        children_born_2018_plus=p.children_born_2018_plus,
        parent_care_count=p.parent_care_count,
        disabled_care_count=p.disabled_care_count,
        life_insurance_premium=p.life_insurance_premium,
        health_insurance_premium=p.health_insurance_premium,
        parent_health_insurance=p.parent_health_insurance,
        pension_insurance_yearly=p.pension_insurance_yearly,
        thai_esg_yearly=p.thai_esg_yearly,
        national_savings_fund=p.national_savings_fund,
        social_enterprise_invest=p.social_enterprise_invest,
        tisa_yearly=p.tisa_yearly,
        housing_loan_interest=p.housing_loan_interest,
        e_receipt=p.e_receipt, travel_deduct=p.travel_deduct,
        donation=p.donation,
        hospital_donation=p.hospital_donation,
        political_donation=p.political_donation,
        tax_country=p.tax_country,
        employer_deducts_tax=p.employer_deducts_tax,
        pvd_withdraw_at_retire=p.pvd_withdraw_at_retire,
        reinvest_surplus=p.reinvest_surplus,
        emergency_reserve_months=p.emergency_reserve_months,
        petty_cash_monthly=p.petty_cash_monthly,
        # Balances & config
        cash_savings=p.cash_savings, pvd_balance=p.pvd_balance,
        rmf_balance=p.rmf_balance, ssf_balance=p.ssf_balance,
        general_save_per_month=p.general_save_per_month,
        rmf_per_month=p.rmf_per_month, ssf_per_month=p.ssf_per_month,
        market_api_provider=p.market_api_provider,
        is_active=p.is_active, created_at=p.created_at,
    )


def _asset_resp(a):
    return InvestmentAssetResponse(
        id=a.id, plan_id=a.plan_id,
        symbol=a.symbol, name=a.name, exchange=a.exchange,
        asset_type=str(a.asset_type),
        current_price=a.current_price, dividend_per_share=a.dividend_per_share,
        current_shares=a.current_shares,
        dca_shares_per_month=a.dca_shares_per_month,
        dca_amount_per_month=a.dca_amount_per_month,
        drip_enabled=a.drip_enabled,
        price_growth_pct=a.price_growth_pct, dividend_growth_pct=a.dividend_growth_pct,
        sort_order=a.sort_order, created_at=a.created_at,
    )


def _goal_resp(g):
    return GoalResponse(
        id=g.id, plan_id=g.plan_id,
        goal_type=str(g.goal_type), name=g.name,
        target_amount=g.target_amount, target_age=g.target_age,
        down_payment_pct=g.down_payment_pct, notes=g.notes,
        created_at=g.created_at,
    )
