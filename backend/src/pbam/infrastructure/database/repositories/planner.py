"""Concrete SQLAlchemy repository implementations for the planner context."""
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from pbam.domain.planner.entities import (
    AssetType,
    Goal,
    GoalType,
    InvestmentAsset,
    LifePlan,
    MarketPrice,
)
from pbam.infrastructure.database.models.planner import (
    GoalModel,
    InvestmentAssetModel,
    LifePlanModel,
    MarketPriceModel,
)


# ── Mappers ────────────────────────────────────────────────────────────────────


def _to_plan(m: LifePlanModel) -> LifePlan:
    return LifePlan(
        id=m.id, user_id=m.user_id, name=m.name,
        current_age=m.current_age, retire_age=m.retire_age, end_age=m.end_age,
        gross_salary=m.gross_salary, side_income_monthly=m.side_income_monthly,
        pvd_rate=m.pvd_rate, pvd_employer_rate=m.pvd_employer_rate,
        social_security_monthly=m.social_security_monthly,
        insurance_yearly=m.insurance_yearly,
        salary_growth_pct=m.salary_growth_pct, side_income_growth_pct=m.side_income_growth_pct,
        inflation_pct=m.inflation_pct,
        invest_return_work_pct=m.invest_return_work_pct,
        invest_return_retire_pct=m.invest_return_retire_pct,
        retire_spend_monthly=m.retire_spend_monthly,
        # Tax deductions — personal & family
        has_spouse_no_income=m.has_spouse_no_income,
        children_count=m.children_count,
        children_born_2018_plus=m.children_born_2018_plus,
        parent_care_count=m.parent_care_count,
        disabled_care_count=m.disabled_care_count,
        # Tax deductions — insurance & investment
        life_insurance_premium=m.life_insurance_premium,
        health_insurance_premium=m.health_insurance_premium,
        parent_health_insurance=m.parent_health_insurance,
        pension_insurance_yearly=m.pension_insurance_yearly,
        thai_esg_yearly=m.thai_esg_yearly,
        national_savings_fund=m.national_savings_fund,
        social_enterprise_invest=m.social_enterprise_invest,
        tisa_yearly=m.tisa_yearly,
        # Tax deductions — government measures
        housing_loan_interest=m.housing_loan_interest,
        e_receipt=m.e_receipt, travel_deduct=m.travel_deduct,
        # Tax deductions — donations
        donation=m.donation,
        hospital_donation=m.hospital_donation,
        political_donation=m.political_donation,
        # Country
        tax_country=m.tax_country,
        employer_deducts_tax=m.employer_deducts_tax,
        pvd_withdraw_at_retire=m.pvd_withdraw_at_retire,
        reinvest_surplus=m.reinvest_surplus,
        emergency_reserve_months=m.emergency_reserve_months,
        petty_cash_monthly=m.petty_cash_monthly,
        # Balances & config
        cash_savings=m.cash_savings, pvd_balance=m.pvd_balance,
        rmf_balance=m.rmf_balance, ssf_balance=m.ssf_balance,
        general_save_per_month=m.general_save_per_month,
        rmf_per_month=m.rmf_per_month, ssf_per_month=m.ssf_per_month,
        market_api_provider=m.market_api_provider, market_api_key=m.market_api_key,
        is_active=m.is_active,
        created_at=m.created_at, updated_at=m.updated_at, deleted_at=m.deleted_at,
    )


def _to_asset(m: InvestmentAssetModel) -> InvestmentAsset:
    return InvestmentAsset(
        id=m.id, user_id=m.user_id, plan_id=m.plan_id,
        symbol=m.symbol, name=m.name, exchange=m.exchange,
        asset_type=AssetType(m.asset_type),
        current_price=m.current_price, dividend_per_share=m.dividend_per_share,
        current_shares=m.current_shares,
        dca_shares_per_month=m.dca_shares_per_month,
        dca_amount_per_month=m.dca_amount_per_month,
        drip_enabled=m.drip_enabled,
        price_growth_pct=m.price_growth_pct, dividend_growth_pct=m.dividend_growth_pct,
        sort_order=m.sort_order,
        created_at=m.created_at, updated_at=m.updated_at, deleted_at=m.deleted_at,
    )


def _to_goal(m: GoalModel) -> Goal:
    return Goal(
        id=m.id, user_id=m.user_id, plan_id=m.plan_id,
        goal_type=GoalType(m.goal_type), name=m.name,
        target_amount=m.target_amount, target_age=m.target_age,
        down_payment_pct=m.down_payment_pct, notes=m.notes,
        created_at=m.created_at, updated_at=m.updated_at, deleted_at=m.deleted_at,
    )


def _to_market_price(m: MarketPriceModel) -> MarketPrice:
    return MarketPrice(
        id=m.id, symbol=m.symbol, exchange=m.exchange,
        price=m.price, dividend_per_share=m.dividend_per_share,
        fetched_at=m.fetched_at, provider=m.provider,
    )


# ── Repositories ───────────────────────────────────────────────────────────────


class LifePlanRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def get_by_id(self, plan_id: UUID, user_id: UUID) -> LifePlan | None:
        stmt = select(LifePlanModel).where(
            LifePlanModel.id == plan_id,
            LifePlanModel.user_id == user_id,
            LifePlanModel.deleted_at.is_(None),
        )
        row = (await self._s.execute(stmt)).scalar_one_or_none()
        return _to_plan(row) if row else None

    async def get_active_by_user(self, user_id: UUID) -> LifePlan | None:
        stmt = select(LifePlanModel).where(
            LifePlanModel.user_id == user_id,
            LifePlanModel.is_active.is_(True),
            LifePlanModel.deleted_at.is_(None),
        ).order_by(LifePlanModel.updated_at.desc()).limit(1)
        row = (await self._s.execute(stmt)).scalar_one_or_none()
        return _to_plan(row) if row else None

    async def list_by_user(self, user_id: UUID) -> list[LifePlan]:
        stmt = select(LifePlanModel).where(
            LifePlanModel.user_id == user_id,
            LifePlanModel.deleted_at.is_(None),
        ).order_by(LifePlanModel.updated_at.desc())
        rows = (await self._s.execute(stmt)).scalars().all()
        return [_to_plan(r) for r in rows]

    async def save(self, plan: LifePlan) -> LifePlan:
        existing = await self._s.get(LifePlanModel, plan.id)
        now = datetime.now(timezone.utc)
        if existing:
            for attr in [
                "name", "current_age", "retire_age", "end_age",
                "gross_salary", "side_income_monthly", "pvd_rate", "pvd_employer_rate",
                "social_security_monthly", "insurance_yearly",
                "salary_growth_pct", "side_income_growth_pct", "inflation_pct",
                "invest_return_work_pct", "invest_return_retire_pct",
                "retire_spend_monthly",
                # Tax deductions
                "has_spouse_no_income", "children_count", "children_born_2018_plus",
                "parent_care_count", "disabled_care_count",
                "life_insurance_premium", "health_insurance_premium", "parent_health_insurance",
                "pension_insurance_yearly", "thai_esg_yearly", "national_savings_fund",
                "social_enterprise_invest", "tisa_yearly",
                "housing_loan_interest", "e_receipt", "travel_deduct",
                "donation", "hospital_donation", "political_donation",
                "tax_country", "employer_deducts_tax", "pvd_withdraw_at_retire",
                "reinvest_surplus", "emergency_reserve_months", "petty_cash_monthly",
                # Balances & config
                "cash_savings", "pvd_balance", "rmf_balance", "ssf_balance",
                "general_save_per_month", "rmf_per_month", "ssf_per_month",
                "market_api_provider", "market_api_key",
                "is_active", "deleted_at",
            ]:
                setattr(existing, attr, getattr(plan, attr))
            existing.updated_at = now
        else:
            self._s.add(LifePlanModel(
                id=plan.id, user_id=plan.user_id, name=plan.name,
                current_age=plan.current_age, retire_age=plan.retire_age, end_age=plan.end_age,
                gross_salary=plan.gross_salary, side_income_monthly=plan.side_income_monthly,
                pvd_rate=plan.pvd_rate, pvd_employer_rate=plan.pvd_employer_rate,
                social_security_monthly=plan.social_security_monthly,
                insurance_yearly=plan.insurance_yearly,
                salary_growth_pct=plan.salary_growth_pct,
                side_income_growth_pct=plan.side_income_growth_pct,
                inflation_pct=plan.inflation_pct,
                invest_return_work_pct=plan.invest_return_work_pct,
                invest_return_retire_pct=plan.invest_return_retire_pct,
                retire_spend_monthly=plan.retire_spend_monthly,
                # Tax deductions
                has_spouse_no_income=plan.has_spouse_no_income,
                children_count=plan.children_count,
                children_born_2018_plus=plan.children_born_2018_plus,
                parent_care_count=plan.parent_care_count,
                disabled_care_count=plan.disabled_care_count,
                life_insurance_premium=plan.life_insurance_premium,
                health_insurance_premium=plan.health_insurance_premium,
                parent_health_insurance=plan.parent_health_insurance,
                pension_insurance_yearly=plan.pension_insurance_yearly,
                thai_esg_yearly=plan.thai_esg_yearly,
                national_savings_fund=plan.national_savings_fund,
                social_enterprise_invest=plan.social_enterprise_invest,
                tisa_yearly=plan.tisa_yearly,
                housing_loan_interest=plan.housing_loan_interest,
                e_receipt=plan.e_receipt, travel_deduct=plan.travel_deduct,
                donation=plan.donation,
                hospital_donation=plan.hospital_donation,
                political_donation=plan.political_donation,
                tax_country=plan.tax_country,
                employer_deducts_tax=plan.employer_deducts_tax,
                pvd_withdraw_at_retire=plan.pvd_withdraw_at_retire,
                reinvest_surplus=plan.reinvest_surplus,
                emergency_reserve_months=plan.emergency_reserve_months,
                petty_cash_monthly=plan.petty_cash_monthly,
                # Balances & config
                cash_savings=plan.cash_savings, pvd_balance=plan.pvd_balance,
                rmf_balance=plan.rmf_balance, ssf_balance=plan.ssf_balance,
                general_save_per_month=plan.general_save_per_month,
                rmf_per_month=plan.rmf_per_month, ssf_per_month=plan.ssf_per_month,
                market_api_provider=plan.market_api_provider,
                market_api_key=plan.market_api_key,
                is_active=plan.is_active,
                created_at=plan.created_at, updated_at=now,
            ))
        await self._s.flush()
        return plan

    async def delete(self, plan_id: UUID, user_id: UUID) -> None:
        model = await self._s.get(LifePlanModel, plan_id)
        if model and model.user_id == user_id:
            model.deleted_at = datetime.now(timezone.utc)
            await self._s.flush()


class InvestmentAssetRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def get_by_id(self, asset_id: UUID, user_id: UUID) -> InvestmentAsset | None:
        stmt = select(InvestmentAssetModel).where(
            InvestmentAssetModel.id == asset_id,
            InvestmentAssetModel.user_id == user_id,
            InvestmentAssetModel.deleted_at.is_(None),
        )
        row = (await self._s.execute(stmt)).scalar_one_or_none()
        return _to_asset(row) if row else None

    async def list_by_plan(self, plan_id: UUID, user_id: UUID) -> list[InvestmentAsset]:
        stmt = select(InvestmentAssetModel).where(
            InvestmentAssetModel.plan_id == plan_id,
            InvestmentAssetModel.user_id == user_id,
            InvestmentAssetModel.deleted_at.is_(None),
        ).order_by(InvestmentAssetModel.sort_order)
        rows = (await self._s.execute(stmt)).scalars().all()
        return [_to_asset(r) for r in rows]

    async def save(self, asset: InvestmentAsset) -> InvestmentAsset:
        existing = await self._s.get(InvestmentAssetModel, asset.id)
        now = datetime.now(timezone.utc)
        if existing:
            for attr in [
                "symbol", "name", "exchange", "current_price", "dividend_per_share",
                "current_shares", "dca_shares_per_month", "dca_amount_per_month",
                "drip_enabled", "price_growth_pct", "dividend_growth_pct", "sort_order",
                "deleted_at",
            ]:
                setattr(existing, attr, getattr(asset, attr))
            existing.asset_type = str(asset.asset_type)
            existing.updated_at = now
        else:
            self._s.add(InvestmentAssetModel(
                id=asset.id, user_id=asset.user_id, plan_id=asset.plan_id,
                symbol=asset.symbol, name=asset.name, exchange=asset.exchange,
                asset_type=str(asset.asset_type),
                current_price=asset.current_price, dividend_per_share=asset.dividend_per_share,
                current_shares=asset.current_shares,
                dca_shares_per_month=asset.dca_shares_per_month,
                dca_amount_per_month=asset.dca_amount_per_month,
                drip_enabled=asset.drip_enabled,
                price_growth_pct=asset.price_growth_pct,
                dividend_growth_pct=asset.dividend_growth_pct,
                sort_order=asset.sort_order,
                created_at=asset.created_at, updated_at=now,
            ))
        await self._s.flush()
        return asset

    async def delete(self, asset_id: UUID, user_id: UUID) -> None:
        model = await self._s.get(InvestmentAssetModel, asset_id)
        if model and model.user_id == user_id:
            model.deleted_at = datetime.now(timezone.utc)
            await self._s.flush()


class GoalRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def get_by_id(self, goal_id: UUID, user_id: UUID) -> Goal | None:
        stmt = select(GoalModel).where(
            GoalModel.id == goal_id,
            GoalModel.user_id == user_id,
            GoalModel.deleted_at.is_(None),
        )
        row = (await self._s.execute(stmt)).scalar_one_or_none()
        return _to_goal(row) if row else None

    async def list_by_plan(self, plan_id: UUID, user_id: UUID) -> list[Goal]:
        stmt = select(GoalModel).where(
            GoalModel.plan_id == plan_id,
            GoalModel.user_id == user_id,
            GoalModel.deleted_at.is_(None),
        ).order_by(GoalModel.target_age)
        rows = (await self._s.execute(stmt)).scalars().all()
        return [_to_goal(r) for r in rows]

    async def save(self, goal: Goal) -> Goal:
        existing = await self._s.get(GoalModel, goal.id)
        now = datetime.now(timezone.utc)
        if existing:
            for attr in [
                "name", "target_amount", "target_age", "down_payment_pct", "notes",
                "deleted_at",
            ]:
                setattr(existing, attr, getattr(goal, attr))
            existing.goal_type = str(goal.goal_type)
            existing.updated_at = now
        else:
            self._s.add(GoalModel(
                id=goal.id, user_id=goal.user_id, plan_id=goal.plan_id,
                goal_type=str(goal.goal_type), name=goal.name,
                target_amount=goal.target_amount, target_age=goal.target_age,
                down_payment_pct=goal.down_payment_pct, notes=goal.notes,
                created_at=goal.created_at, updated_at=now,
            ))
        await self._s.flush()
        return goal

    async def delete(self, goal_id: UUID, user_id: UUID) -> None:
        model = await self._s.get(GoalModel, goal_id)
        if model and model.user_id == user_id:
            model.deleted_at = datetime.now(timezone.utc)
            await self._s.flush()


class MarketPriceRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def get_latest(self, symbol: str, exchange: str) -> MarketPrice | None:
        stmt = select(MarketPriceModel).where(
            MarketPriceModel.symbol == symbol,
            MarketPriceModel.exchange == exchange,
        ).order_by(MarketPriceModel.fetched_at.desc()).limit(1)
        row = (await self._s.execute(stmt)).scalar_one_or_none()
        return _to_market_price(row) if row else None

    async def save(self, price: MarketPrice) -> MarketPrice:
        self._s.add(MarketPriceModel(
            id=price.id, symbol=price.symbol, exchange=price.exchange,
            price=price.price, dividend_per_share=price.dividend_per_share,
            fetched_at=price.fetched_at, provider=price.provider,
        ))
        await self._s.flush()
        return price

    async def list_by_symbols(self, symbols: list[str], exchange: str) -> list[MarketPrice]:
        # Get latest price for each symbol
        results = []
        for sym in symbols:
            p = await self.get_latest(sym, exchange)
            if p:
                results.append(p)
        return results
