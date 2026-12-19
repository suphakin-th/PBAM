/** TypeScript interfaces mirroring the planner domain entities. */

export type AssetType = 'stock' | 'etf' | 'rmf' | 'ssf' | 'ltf' | 'pvd' | 'bond' | 'gold' | 'reit' | 'crypto' | 'general_savings'
export type GoalType = 'house' | 'car' | 'education' | 'travel' | 'emergency' | 'custom'

export interface LifePlan {
  id: string
  name: string
  current_age: number
  retire_age: number
  end_age: number
  gross_salary: number
  side_income_monthly: number
  pvd_rate: number
  pvd_employer_rate: number
  social_security_monthly: number
  insurance_yearly: number
  salary_growth_pct: number
  side_income_growth_pct: number
  inflation_pct: number
  invest_return_work_pct: number
  invest_return_retire_pct: number
  retire_spend_monthly: number
  // Tax deductions — personal & family
  has_spouse_no_income: boolean
  children_count: number
  children_born_2018_plus: number
  parent_care_count: number
  disabled_care_count: number
  // Tax deductions — insurance & investment
  life_insurance_premium: number
  health_insurance_premium: number
  parent_health_insurance: number
  pension_insurance_yearly: number
  thai_esg_yearly: number
  national_savings_fund: number
  social_enterprise_invest: number
  tisa_yearly: number
  // Tax deductions — government measures
  housing_loan_interest: number
  e_receipt: number
  travel_deduct: number
  // Tax deductions — donations
  donation: number
  hospital_donation: number
  political_donation: number
  // Country
  tax_country: string
  employer_deducts_tax: boolean
  pvd_withdraw_at_retire: boolean
  // Savings strategy
  reinvest_surplus: boolean       // toggle: auto re-invest leftover free cash into stocks
  emergency_reserve_months: number // keep N months of expenses as cash, rest → invest
  petty_cash_monthly: number      // fixed monthly cash to keep aside
  // Balances
  cash_savings: number
  pvd_balance: number
  rmf_balance: number
  ssf_balance: number
  general_save_per_month: number
  rmf_per_month: number
  ssf_per_month: number
  market_api_provider: string
  is_active: boolean
  created_at: string
}

export interface InvestmentAsset {
  id: string
  plan_id: string
  symbol: string
  name: string
  exchange: string
  asset_type: AssetType
  current_price: number
  dividend_per_share: number
  current_shares: number
  dca_shares_per_month: number
  dca_amount_per_month: number
  drip_enabled: boolean
  price_growth_pct: number
  dividend_growth_pct: number
  sort_order: number
  created_at: string
}

export interface Goal {
  id: string
  plan_id: string
  goal_type: GoalType
  name: string
  target_amount: number
  target_age: number
  down_payment_pct: number
  notes: string
  created_at: string
}

export interface PlanDetail {
  plan: LifePlan
  assets: InvestmentAsset[]
  goals: Goal[]
}

export interface MarketPrice {
  symbol: string
  exchange: string
  price: number
  dividend_per_share: number | null
  fetched_at: string
  provider: string
}

export interface CategorySpending {
  category_id: string | null
  name: string
  color: string | null
  monthly_avg_thb: number
  total_thb: number
  transaction_count: number
}

export interface GoalImpact {
  goal_id: string
  goal_name: string
  goal_type: string
  target_amount: number
  down_payment_amount: number
  original_months_to_save: number
  adjusted_months_to_save: number
  delay_months: number
  reason: string
}

export interface MonthlySpending {
  year_month: string
  category_id: string | null
  name: string
  color: string | null
  total_thb: number
  count: number
}

export interface SpendingAnalysis {
  plan_free_cash_monthly: number
  actual_spending_monthly: number
  gap_monthly: number
  top_expense_categories: CategorySpending[]
  goal_impacts: GoalImpact[]
  advice: string[]
  lookback_months: number
  total_transactions: number
  monthly_breakdown: MonthlySpending[]
}

// Simulation types (frontend-only computation)
export interface SimulationRow {
  year: number
  age: number
  phase: 'work' | 'retire'
  salary: number
  sideIncome: number
  tax: number
  freeMonthly: number
  pvd: number
  rmf: number
  ssf: number
  generalSavings: number
  assets: { assetId: string; symbol: string; shares: number; value: number; dividend: number }[]
  totalWealth: number
  retireSpendMonthly?: number
  retireNeedYearly?: number
}

export interface DividendTaxCredit {
  totalDividend: number        // total annual dividends from assets
  corporateTaxRate: number     // e.g. 20%
  taxCredit: number            // dividend × corpRate / (100 - corpRate)
  grossUpIncome: number        // dividend + taxCredit
  withholdingTax: number       // 10% of dividend
  taxIfIncluded: number        // tax on grossed-up amount at marginal rate
  netBenefit: number           // positive = better to include in filing
  shouldIncludeInFiling: boolean
}

export interface TaxResult {
  gross: number
  deductions: number
  netTaxable: number
  tax: number
  effectiveRate: number
  combinedDeduction: number
  brackets: { range: string; rate: number; taxable: number; tax: number }[]
  dividendCredit?: DividendTaxCredit
}

// Stock presets for quick add
export interface StockPreset {
  symbol: string
  name: string
  price: number
  dividend: number
}
