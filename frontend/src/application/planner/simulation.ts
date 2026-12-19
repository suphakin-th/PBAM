/**
 * Life Planner simulation engine — ported from life-planner.jsx to TypeScript.
 * Generalized to support multiple dynamic investment assets.
 * Comprehensive Thai tax calculation based on 2568 rules + TISA (2569+).
 * Assets of type RMF/SSF/Thai ESG automatically feed into tax deductions.
 */
import type { LifePlan, InvestmentAsset, SimulationRow, TaxResult, DividendTaxCredit } from '@/domain/planner'

// Thai progressive tax brackets
const TAX_BRACKETS: [number, number][] = [
  [150_000, 0],
  [300_000, 0.05],
  [500_000, 0.10],
  [750_000, 0.15],
  [1_000_000, 0.20],
  [2_000_000, 0.25],
  [5_000_000, 0.30],
  [Infinity, 0.35],
]

function applyThaiBrackets(net: number): { tax: number; brackets: TaxResult['brackets'] } {
  let tax = 0
  let prev = 0
  const brackets: TaxResult['brackets'] = []

  for (const [limit, rate] of TAX_BRACKETS) {
    const taxable = Math.max(0, Math.min(net, limit) - prev)
    const t = taxable * rate
    brackets.push({
      range: `${fmt(prev)}–${limit === Infinity ? '∞' : fmt(limit)}`,
      rate,
      taxable,
      tax: t,
    })
    tax += t
    prev = limit
    if (net <= limit) break
  }

  return { tax: Math.max(0, tax), brackets }
}

/**
 * Sum yearly DCA cost for assets of given types.
 * Uses dca_amount_per_month if set, otherwise dca_shares_per_month * current_price.
 */
function assetYearlyCost(assets: InvestmentAsset[], types: string[]): number {
  return assets
    .filter((a) => types.includes(a.asset_type))
    .reduce((sum, a) => {
      const monthly = a.dca_amount_per_month > 0
        ? a.dca_amount_per_month
        : a.dca_shares_per_month * a.current_price
      return sum + monthly * 12
    }, 0)
}

/**
 * Calculate Thai tax with full asset integration.
 * RMF assets → retirement combined cap, SSF assets → retirement combined cap,
 * Thai ESG assets feed into ESG deduction.
 */
export function calcTax(plan: LifePlan, assets: InvestmentAsset[] = []): TaxResult {
  /** Safely coerce API values (may be Decimal strings, null, undefined) to number. */
  const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
  const sal = n(plan.gross_salary) * 12
  const side = n(plan.side_income_monthly) * 12
  const gross = sal + side

  if ((plan.tax_country || 'TH') !== 'TH') {
    return calcTaxGeneric(gross)
  }

  // ── 1. Expense deductions ──
  const salaryExpense = Math.min(sal * 0.5, 100_000)
  const sideExpense = side * 0.6

  // ── 2. Personal & family ──
  const personal = 60_000
  const spouse = plan.has_spouse_no_income ? 60_000 : 0
  const pre2018Children = Math.max(0, n(plan.children_count) - n(plan.children_born_2018_plus))
  const childrenDed = pre2018Children * 30_000 + n(plan.children_born_2018_plus) * 60_000
  const parentDed = Math.min(n(plan.parent_care_count), 4) * 30_000
  const disabledDed = n(plan.disabled_care_count) * 60_000

  // ── 3. Insurance ──
  const lifeIns = Math.min(n(plan.life_insurance_premium), 100_000)
  const healthIns = Math.min(n(plan.health_insurance_premium), 25_000)
  const insCombined = Math.min(lifeIns + healthIns, 100_000)
  const parentHealth = Math.min(n(plan.parent_health_insurance), 15_000)
  const socialSec = Math.min(n(plan.social_security_monthly) * 12, 9_000)

  // ── 4. Retirement fund combined cap (500,000) ──
  // Include: PVD + plan.rmf_per_month + RMF-type assets + SSF-type assets + plan.ssf_per_month + pension + national savings
  const pvdDed = n(plan.gross_salary) * (n(plan.pvd_rate) / 100) * 12
  const rmfFromPlan = n(plan.rmf_per_month) * 12
  const rmfFromAssets = assetYearlyCost(assets, ['rmf'])
  const totalRmf = Math.min(rmfFromPlan + rmfFromAssets, gross * 0.30)
  const ssfFromPlan = n(plan.ssf_per_month) * 12
  const ssfFromAssets = assetYearlyCost(assets, ['ssf'])
  const totalSsf = Math.min(ssfFromPlan + ssfFromAssets, gross * 0.30, 200_000)
  const pensionIns = Math.min(n(plan.pension_insurance_yearly), gross * 0.15, 200_000)
  const nationalSF = Math.min(n(plan.national_savings_fund), 30_000)
  const retirementCombined = Math.min(pvdDed + totalRmf + totalSsf + pensionIns + nationalSF, 500_000)

  // ── 5. ESG fund (separate cap) ──
  const esgFromPlan = n(plan.thai_esg_yearly)
  const esgFromAssets = assetYearlyCost(assets, ['etf']) // ETF-type assets can be Thai ESG
  const thaiEsg = Math.min(esgFromPlan + esgFromAssets, gross * 0.30, 300_000)

  // ── 6. TISA (2026+, income-based multiplier) ──
  const tisaActual = Math.min(n(plan.tisa_yearly), 800_000)
  const tisaDed = gross <= 1_500_000
    ? tisaActual * 1.3
    : tisaActual * 0.7

  // ── 7. Other investment ──
  const socialEnt = Math.min(n(plan.social_enterprise_invest), 100_000)

  // ── 8. Government measures ──
  const housing = Math.min(n(plan.housing_loan_interest), 100_000)
  const eReceipt = Math.min(n(plan.e_receipt), 50_000)
  const travel = Math.min(n(plan.travel_deduct), 30_000)

  // ── 9. Donations ──
  const political = Math.min(n(plan.political_donation), 10_000)

  const dedBeforeDonation =
    salaryExpense + sideExpense
    + personal + spouse + childrenDed + parentDed + disabledDed
    + insCombined + parentHealth + socialSec
    + retirementCombined + thaiEsg + tisaDed + socialEnt
    + housing + eReceipt + travel
    + political

  const netForDonationCap = Math.max(0, gross - dedBeforeDonation)
  const donationCap = netForDonationCap * 0.10
  const generalDon = Math.min(n(plan.donation), donationCap)
  const hospitalDon = Math.min(n(plan.hospital_donation) * 2, donationCap)

  const totalDeductions = dedBeforeDonation + generalDon + hospitalDon
  const net = Math.max(0, gross - totalDeductions)
  const { tax, brackets } = applyThaiBrackets(net)

  // ── Dividend Tax Credit (เครดิตภาษีเงินปันผล) ──
  // Calculate whether it's beneficial to include dividends in annual filing
  const totalDividend = assets.reduce((sum, a) => {
    const divPerShare = n(a.dividend_per_share)
    const shares = n(a.current_shares)
    return sum + divPerShare * shares
  }, 0)

  let dividendCredit: DividendTaxCredit | undefined
  if (totalDividend > 0) {
    const corpTaxRate = 20 // Standard Thai corporate tax rate
    const creditRate = corpTaxRate / (100 - corpTaxRate) // 20/80 = 0.25
    const taxCreditAmt = totalDividend * creditRate
    const grossUpIncome = totalDividend + taxCreditAmt
    const withholdingTax = totalDividend * 0.10 // 10% withholding

    // Tax if included: calculate tax on (net + grossUpIncome) minus tax on (net)
    const { tax: taxWithDiv } = applyThaiBrackets(net + grossUpIncome)
    const taxOnDivPortion = taxWithDiv - tax
    // Net benefit: if taxOnDivPortion < withholdingTax + taxCreditAmt, include in filing
    // Because you get back: taxCredit + withholdingTax - taxOnDivPortion
    const netBenefit = taxCreditAmt + withholdingTax - taxOnDivPortion

    dividendCredit = {
      totalDividend,
      corporateTaxRate: corpTaxRate,
      taxCredit: taxCreditAmt,
      grossUpIncome,
      withholdingTax,
      taxIfIncluded: taxOnDivPortion,
      netBenefit,
      shouldIncludeInFiling: netBenefit > 0,
    }
  }

  return {
    gross,
    deductions: totalDeductions,
    netTaxable: net,
    tax,
    effectiveRate: gross > 0 ? (tax / gross) * 100 : 0,
    combinedDeduction: retirementCombined,
    brackets,
    dividendCredit,
  }
}

export interface TaxOptSuggestion {
  category: string
  label: string
  currentUsed: number
  cap: number
  remaining: number
  taxSavings: number        // how much tax decreases if you invest the remaining amount
  monthlyInvest: number     // remaining / 12
  marginalRate: number      // current marginal tax rate (e.g. 0.20 = 20%)
  effectiveSavingsRate: number // taxSavings / remaining — actual % you save per baht invested
  allocated: number          // how much budget is allocated to this category
  allocatedSavings: number   // tax savings from the allocated amount only
}

/** Year-by-year tax optimization projection row */
export interface TaxOptYearRow {
  year: number
  age: number
  salary: number
  grossIncome: number
  currentTax: number
  optimizedTax: number
  taxSaved: number
  marginalRate: number
  cumulativeSaved: number
  totalInvested: number      // cumulative amount invested in deduction instruments
  budget: number             // monthly budget available this year
  allocations: { category: string; label: string; amount: number; taxSaved: number }[]
  // Income & expense breakdown (monthly)
  netIncomeMonthly: number   // take-home after PVD, SSC, tax
  sideIncomeMonthly: number
  expenseBreakdown: { label: string; amount: number }[]  // monthly expenses list
  totalExpenseMonthly: number
}


/**
 * Full tax optimization result: per-category suggestions + year-by-year projection.
 */
export interface TaxOptResult {
  suggestions: TaxOptSuggestion[]
  yearPlan: TaxOptYearRow[]
  totalSavingsOverPlan: number
  totalInvestedOverPlan: number
  monthlyBudget: number       // user's free cash per month
  budgetAllocatedSavings: number // tax saved if investing only the budget optimally
}

/**
 * Get the marginal tax rate for a given net taxable income.
 */
function getMarginalRate(netTaxable: number): number {
  for (const [limit, rate] of TAX_BRACKETS) {
    if (netTaxable <= limit) return rate
  }
  return 0.35
}

/**
 * Calculate tax optimization: per-category suggestions with marginal rate,
 * plus a year-by-year projection adapting to salary growth.
 */
export function calcTaxOptimization(plan: LifePlan, assets: InvestmentAsset[] = []): TaxOptResult {
  const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
  const r = Math.round
  const sal = n(plan.gross_salary) * 12
  const side = n(plan.side_income_monthly) * 12
  const gross = sal + side

  if ((plan.tax_country || 'TH') !== 'TH' || gross <= 0) {
    return { suggestions: [], yearPlan: [], totalSavingsOverPlan: 0, totalInvestedOverPlan: 0, monthlyBudget: 0, budgetAllocatedSavings: 0 }
  }

  const currentTax = calcTax(plan, assets)
  const marginalRate = getMarginalRate(currentTax.netTaxable)

  // Helper: calculate tax if we add extra deduction
  const taxWithExtra = (extraDed: number): number => {
    const net = Math.max(0, currentTax.netTaxable - extraDed)
    return applyThaiBrackets(net).tax
  }

  const suggestions: TaxOptSuggestion[] = []

  // ── Category calculations ──

  const pvdDed = n(plan.gross_salary) * (n(plan.pvd_rate) / 100) * 12
  const rmfFromPlan = n(plan.rmf_per_month) * 12
  const rmfFromAssets = assetYearlyCost(assets, ['rmf'])
  const totalRmf = Math.min(rmfFromPlan + rmfFromAssets, gross * 0.30)
  const ssfFromPlan = n(plan.ssf_per_month) * 12
  const ssfFromAssets = assetYearlyCost(assets, ['ssf'])
  const totalSsf = Math.min(ssfFromPlan + ssfFromAssets, gross * 0.30, 200_000)
  const pensionIns = Math.min(n(plan.pension_insurance_yearly), gross * 0.15, 200_000)
  const nationalSF = Math.min(n(plan.national_savings_fund), 30_000)

  const addSuggestion = (category: string, label: string, used: number, cap: number) => {
    const remaining = r(Math.max(0, cap - used))
    if (remaining <= 0) return
    const savings = r(currentTax.tax - taxWithExtra(remaining))
    suggestions.push({
      category, label,
      currentUsed: r(used), cap: r(cap), remaining,
      taxSavings: savings,
      monthlyInvest: r(remaining / 12),
      marginalRate,
      effectiveSavingsRate: remaining > 0 ? Math.round((savings / remaining) * 100) / 100 : 0,
      allocated: 0, allocatedSavings: 0,
    })
  }

  // RMF
  const rmfCap = Math.min(gross * 0.30, 500_000 - pvdDed - totalSsf - pensionIns - nationalSF)
  addSuggestion('rmf', 'RMF (กองทุนรวมเพื่อการเลี้ยงชีพ)', totalRmf, rmfCap)

  // SSF
  const ssfCap = Math.min(gross * 0.30, 200_000, 500_000 - pvdDed - totalRmf - pensionIns - nationalSF)
  addSuggestion('ssf', 'SSF (กองทุนรวมเพื่อการออม)', totalSsf, ssfCap)

  // Thai ESG (separate cap)
  const esgUsed = n(plan.thai_esg_yearly) + assetYearlyCost(assets, ['etf'])
  const esgCap = Math.min(gross * 0.30, 300_000)
  addSuggestion('esg', 'Thai ESG (กองทุนรวม Thai ESG)', esgUsed, esgCap)

  // Life + Health Insurance (combined cap 100k)
  const lifeIns = Math.min(n(plan.life_insurance_premium), 100_000)
  const healthIns = Math.min(n(plan.health_insurance_premium), 25_000)
  const insCombined = Math.min(lifeIns + healthIns, 100_000)
  addSuggestion('insurance', 'ประกันชีวิต + สุขภาพ', insCombined, 100_000)

  // Pension Insurance
  const pensionCap = Math.min(gross * 0.15, 200_000)
  addSuggestion('pension', 'ประกันบำนาญ', pensionIns, pensionCap)

  // TISA (multiplied deduction)
  const tisaActual = n(plan.tisa_yearly)
  const tisaRemain = Math.max(0, 800_000 - tisaActual)
  if (tisaRemain > 0) {
    const multiplier = gross <= 1_500_000 ? 1.3 : 0.7
    const dedGain = tisaRemain * multiplier
    const savings = r(currentTax.tax - taxWithExtra(dedGain))
    suggestions.push({
      category: 'tisa',
      label: `TISA (บัญชีออมทรัพย์เพื่อลงทุน, ${multiplier}x)`,
      currentUsed: r(tisaActual), cap: 800_000, remaining: r(tisaRemain),
      taxSavings: savings,
      monthlyInvest: r(tisaRemain / 12),
      marginalRate,
      effectiveSavingsRate: tisaRemain > 0 ? Math.round((savings / tisaRemain) * 100) / 100 : 0,
      allocated: 0, allocatedSavings: 0,
    })
  }

  // Sort by effective savings rate (best ROI first)
  suggestions.sort((a, b) => b.effectiveSavingsRate - a.effectiveSavingsRate)

  // ── Budget-aware allocation ──
  // Calculate user's free cash/month from simulation, then allocate optimally
  // across deduction categories sorted by ROI (effective savings rate).
  const pvdEmployee = sal * (n(plan.pvd_rate) / 100)
  const ssc = Math.min(n(plan.social_security_monthly) * 12, 9_000)
  const assetCommit = assets.reduce((s, a) => {
    const shares = n(a.dca_shares_per_month)
    const price = n(a.current_price)
    return s + (shares > 0 ? shares * price : n(a.dca_amount_per_month))
  }, 0) * 12
  const rmfSsf = (n(plan.rmf_per_month) + n(plan.ssf_per_month)) * 12
  const generalSave = n(plan.general_save_per_month) * 12
  const insYearly = n(plan.insurance_yearly)
  const taxNow = currentTax.tax
  const netIncome = plan.employer_deducts_tax ? sal - pvdEmployee - ssc : sal - pvdEmployee - ssc - taxNow
  // Match simulation's free cash: income - investment commitments (no living expenses subtracted)
  const committed = assetCommit + rmfSsf + generalSave + insYearly
  const freeCashYearly = Math.max(0, netIncome + side - committed)
  const monthlyBudget = r(freeCashYearly / 12)

  // Allocate budget across suggestions by best ROI first
  // Use cumulative deduction so each allocation accounts for previous ones
  let budgetLeft = freeCashYearly
  let cumulativeDeduction = 0
  for (const sg of suggestions) {
    if (budgetLeft <= 0) break
    const alloc = Math.min(sg.remaining, budgetLeft)
    const dedMultiplier = sg.category === 'tisa'
      ? (gross <= 1_500_000 ? 1.3 : 0.7) : 1
    const prevTax = applyThaiBrackets(Math.max(0, currentTax.netTaxable - cumulativeDeduction)).tax
    cumulativeDeduction += alloc * dedMultiplier
    const newTax = applyThaiBrackets(Math.max(0, currentTax.netTaxable - cumulativeDeduction)).tax
    sg.allocated = r(alloc)
    sg.allocatedSavings = r(prevTax - newTax)
    budgetLeft -= alloc
  }
  const budgetTaxSaved = suggestions.reduce((s, sg) => s + sg.allocatedSavings, 0)

  // ── Year-by-year projection (budget-aware) ──
  const salGrowth = 1 + n(plan.salary_growth_pct) / 100
  const sideGrowth = 1 + n(plan.side_income_growth_pct) / 100
  const yearsToRetire = Math.max(1, plan.retire_age - plan.current_age)

  const yearPlan: TaxOptYearRow[] = []
  let cumSaved = 0
  let cumInvested = 0

  for (let y = 0; y < yearsToRetire; y++) {
    const age = plan.current_age + y
    const ySal = sal * Math.pow(salGrowth, y)
    const ySide = side * Math.pow(sideGrowth, y)
    const yGross = ySal + ySide

    // Expense deductions (scale with salary)
    const yExpDed = Math.min(ySal * 0.5, 100_000) + ySide * 0.6

    // Fixed deductions
    const personal = 60_000
    const spouse = plan.has_spouse_no_income ? 60_000 : 0
    const childrenDed = Math.max(0, n(plan.children_count) - n(plan.children_born_2018_plus)) * 30_000
      + n(plan.children_born_2018_plus) * 60_000
    const parentDed = Math.min(n(plan.parent_care_count), 4) * 30_000
    const disabledDed = n(plan.disabled_care_count) * 60_000
    const insFixed = Math.min(lifeIns + healthIns, 100_000)
      + Math.min(n(plan.parent_health_insurance), 15_000)
      + Math.min(n(plan.social_security_monthly) * 12, 9_000)
    const govFixed = Math.min(n(plan.housing_loan_interest), 100_000)
      + Math.min(n(plan.e_receipt), 50_000)
      + Math.min(n(plan.travel_deduct), 30_000)
      + Math.min(n(plan.political_donation), 10_000)

    const yPvd = n(plan.gross_salary) * Math.pow(salGrowth, y) * (n(plan.pvd_rate) / 100) * 12
    const yRetireCurrent = Math.min(yPvd + totalRmf + totalSsf + pensionIns + nationalSF, 500_000)
    const yEsgCurrent = Math.min(esgUsed, yGross * 0.30, 300_000)
    const yTisaCurrent = n(plan.tisa_yearly) * (yGross <= 1_500_000 ? 1.3 : 0.7)

    const fixedDed = yExpDed + personal + spouse + childrenDed + parentDed + disabledDed
      + insFixed + govFixed

    // Current scenario
    const currentDed = fixedDed + yRetireCurrent + yEsgCurrent + yTisaCurrent
    const currentNetBefore = Math.max(0, yGross - currentDed)
    const donCap = currentNetBefore * 0.10
    const donDed = Math.min(n(plan.donation), donCap) + Math.min(n(plan.hospital_donation) * 2, donCap)
    const currentNet = Math.max(0, currentNetBefore - donDed)
    const yCurrentTax = applyThaiBrackets(currentNet).tax

    // Budget for this year (grows with salary)
    const yPvdE = ySal * (n(plan.pvd_rate) / 100)
    const yNetInc = plan.employer_deducts_tax ? ySal - yPvdE - ssc : ySal - yPvdE - ssc - yCurrentTax
    // Match simulation: income - investment commitments (no living expenses)
    const yFree = Math.max(0, yNetInc + ySide - assetCommit - rmfSsf - generalSave - insYearly)
    const yBudget = r(yFree / 12)

    // Budget-aware optimized: allocate free cash to best categories
    const deductionSlots = [
      { cat: 'rmf', label: 'RMF', remain: Math.max(0, Math.min(yGross * 0.30, 500_000 - yPvd - pensionIns - nationalSF) - totalRmf) },
      { cat: 'ssf', label: 'SSF', remain: Math.max(0, Math.min(yGross * 0.30, 200_000, 500_000 - yPvd - totalRmf - pensionIns - nationalSF) - totalSsf) },
      { cat: 'esg', label: 'Thai ESG', remain: Math.max(0, Math.min(yGross * 0.30, 300_000) - esgUsed) },
      { cat: 'insurance', label: 'ประกันชีวิต', remain: Math.max(0, 100_000 - insCombined) },
      { cat: 'pension', label: 'ประกันบำนาญ', remain: Math.max(0, Math.min(yGross * 0.15, 200_000) - pensionIns) },
      { cat: 'tisa', label: 'TISA', remain: Math.max(0, 800_000 - tisaActual) },
    ]

    // Greedy allocation: fill each slot by ROI order until budget runs out
    let yBudgetLeft = yFree
    let extraDeduction = 0
    const allocations: TaxOptYearRow['allocations'] = []
    for (const slot of deductionSlots) {
      if (yBudgetLeft <= 0 || slot.remain <= 0) continue
      const alloc = r(Math.min(slot.remain, yBudgetLeft))
      const dedMultiplier = slot.cat === 'tisa' ? (yGross <= 1_500_000 ? 1.3 : 0.7) : 1
      const prevTax = applyThaiBrackets(Math.max(0, currentNet - extraDeduction)).tax
      extraDeduction += alloc * dedMultiplier
      const taxAfter = applyThaiBrackets(Math.max(0, currentNet - extraDeduction)).tax
      allocations.push({ category: slot.cat, label: slot.label, amount: alloc, taxSaved: r(prevTax - taxAfter) })
      yBudgetLeft -= alloc
    }

    const yOptTax = applyThaiBrackets(Math.max(0, currentNet - extraDeduction)).tax
    const saved = r(yCurrentTax - yOptTax)
    const yearInvest = r(yFree - yBudgetLeft)
    cumSaved += saved
    cumInvested += yearInvest

    // Build expense breakdown (monthly)
    const expenseBreakdown: TaxOptYearRow['expenseBreakdown'] = [
      { label: 'PVD (พนักงาน)', amount: r(yPvdE / 12) },
      { label: 'ประกันสังคม', amount: r(ssc / 12) },
      { label: 'ภาษี', amount: r(yCurrentTax / 12) },
      { label: 'DCA หุ้น/กองทุน', amount: r(assetCommit / 12) },
      { label: 'RMF + SSF', amount: r(rmfSsf / 12) },
      { label: 'ออมทั่วไป', amount: r(generalSave / 12) },
      { label: 'ประกัน', amount: r(insYearly / 12) },
    ].filter((e) => e.amount > 0)
    const totalExpMo = expenseBreakdown.reduce((s, e) => s + e.amount, 0)

    yearPlan.push({
      year: y + 1,
      age,
      salary: r(ySal / 12),
      grossIncome: r(yGross),
      currentTax: r(yCurrentTax),
      optimizedTax: r(yOptTax),
      taxSaved: saved,
      marginalRate: getMarginalRate(currentNet),
      cumulativeSaved: cumSaved,
      totalInvested: cumInvested,
      budget: yBudget,
      allocations,
      netIncomeMonthly: r(yNetInc / 12),
      sideIncomeMonthly: r(ySide / 12),
      expenseBreakdown,
      totalExpenseMonthly: totalExpMo,
    })
  }

  return {
    suggestions,
    yearPlan,
    totalSavingsOverPlan: cumSaved,
    totalInvestedOverPlan: cumInvested,
    monthlyBudget,
    budgetAllocatedSavings: r(budgetTaxSaved),
  }
}

function calcTaxGeneric(gross: number): TaxResult {
  const tax = gross * 0.20
  return {
    gross,
    deductions: 0,
    netTaxable: gross,
    tax,
    effectiveRate: gross > 0 ? (tax / gross) * 100 : 0,
    combinedDeduction: 0,
    brackets: [{ range: 'Flat 20%', rate: 0.20, taxable: gross, tax }],
  }
}

function getSocialSecurity(year: number): number {
  if (year <= 3) return 875
  if (year <= 6) return 1000
  return 1150
}

export function simulate(plan: LifePlan, assets: InvestmentAsset[]): SimulationRow[] {
  /** Safely coerce API values (may be Decimal strings, null, undefined) to number. */
  const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
  const workYears = n(plan.retire_age) - n(plan.current_age)
  const retireYears = n(plan.end_age) - n(plan.retire_age)

  const rW = n(plan.invest_return_work_pct) / 100
  const rR = n(plan.invest_return_retire_pct) / 100
  const sG = n(plan.salary_growth_pct) / 100
  const sdG = n(plan.side_income_growth_pct) / 100
  const inf = n(plan.inflation_pct) / 100

  // Mutable state for funds
  let pvd = n(plan.pvd_balance)
  let rmf = n(plan.rmf_balance)
  let ssf = n(plan.ssf_balance)
  let gen = n(plan.cash_savings)
  let sal = n(plan.gross_salary)
  let side = n(plan.side_income_monthly)
  let retMo = n(plan.retire_spend_monthly)

  // Per-asset mutable state
  const assetState = assets.map((a) => ({
    id: a.id,
    symbol: a.symbol,
    assetType: a.asset_type,
    shares: n(a.current_shares),
    price: n(a.current_price),
    div: n(a.dividend_per_share),
    priceGrowth: n(a.price_growth_pct) / 100,
    divGrowth: n(a.dividend_growth_pct) / 100,
    dcaShares: n(a.dca_shares_per_month),
    dcaAmount: n(a.dca_amount_per_month),
    drip: a.drip_enabled ?? true,
  }))

  const rows: SimulationRow[] = []

  // ── Working Years ──────────────────────────────────────────────────────────
  for (let y = 1; y <= workYears; y++) {
    if (y > 1) {
      sal *= 1 + sG
      side *= 1 + sdG
    }

    const pvdE = sal * (n(plan.pvd_rate) / 100) * 12
    const pvdEr = sal * (n(plan.pvd_employer_rate) / 100) * 12
    pvd = pvd * (1 + rW) + pvdE + pvdEr

    // Generic fund contributions (plan-level, not individual asset DCA)
    rmf = rmf * (1 + rW) + n(plan.rmf_per_month) * 12
    ssf = ssf * (1 + rW) + n(plan.ssf_per_month) * 12
    gen = gen * (1 + rW) + n(plan.general_save_per_month) * 12

    // Process ALL investment assets uniformly — track shares, DCA, DRIP
    const assetBreakdowns = assetState.map((a) => {
      const pr = a.price * Math.pow(1 + a.priceGrowth, y)
      const dv = a.div * Math.pow(1 + a.divGrowth, y)
      // DCA: by shares or by amount (convert amount to shares at current price)
      if (a.dcaAmount > 0 && pr > 0) {
        a.shares += (a.dcaAmount / pr) * 12
      } else {
        a.shares += a.dcaShares * 12
      }
      const div = a.shares * dv
      if (a.drip && pr > 0) {
        a.shares += Math.floor(div / pr)
      }
      const value = a.shares * pr
      return { assetId: a.id, symbol: a.symbol, shares: Math.floor(a.shares), value: Math.round(value), dividend: Math.round(div) }
    })

    const totalAssetValue = assetBreakdowns.reduce((s, a) => s + a.value, 0)
    const tot = pvd + rmf + ssf + gen + totalAssetValue

    // Use comprehensive tax calculation with assets
    const { tax } = calcTax({ ...plan, gross_salary: sal, side_income_monthly: side }, assets)

    const annSal = sal * 12
    const annSide = side * 12
    const ssc = getSocialSecurity(y) * 12

    // If employer deducts tax (หัก ณ ที่จ่าย), tax is already taken from gross salary
    // so we don't subtract it again — it's built into the gross→net conversion
    const netInc = plan.employer_deducts_tax ? annSal - pvdE - ssc : annSal - pvdE - ssc - tax

    // Total monthly commitments: all asset DCA + fund contributions + insurance
    const totalAssetCostYearly = assetState.reduce((s, a) => {
      if (a.dcaAmount > 0) return s + a.dcaAmount * 12
      const pr = a.price * Math.pow(1 + a.priceGrowth, y)
      return s + a.dcaShares * 12 * pr
    }, 0)
    const commit = n(plan.rmf_per_month) * 12 + n(plan.ssf_per_month) * 12
      + totalAssetCostYearly
      + n(plan.general_save_per_month) * 12
      + n(plan.insurance_yearly)
    const freeMo = Math.round((netInc + annSide - commit) / 12)

    rows.push({
      year: y,
      age: plan.current_age + y,
      phase: 'work',
      salary: Math.round(sal),
      sideIncome: Math.round(side),
      tax: Math.round(tax),
      freeMonthly: freeMo,
      pvd: Math.round(pvd),
      rmf: Math.round(rmf),
      ssf: Math.round(ssf),
      generalSavings: Math.round(gen),
      assets: assetBreakdowns,
      totalWealth: Math.round(tot),
    })
  }

  // ── PVD withdrawal at retirement ──────────────────────────────────────────
  if (plan.pvd_withdraw_at_retire) {
    gen += pvd  // lump-sum PVD into general savings
    pvd = 0
  }

  // ── Retirement Years ───────────────────────────────────────────────────────
  for (let y = 1; y <= retireYears; y++) {
    retMo *= 1 + inf
    const need = retMo * 12

    pvd *= 1 + rR
    rmf *= 1 + rR
    ssf *= 1 + rR
    gen *= 1 + rR

    // Dividends from all assets
    let totalDiv = 0
    const assetBreakdowns = assetState.map((a) => {
      const pr = a.price * Math.pow(1 + a.priceGrowth, workYears + y)
      const dv = a.div * Math.pow(1 + a.divGrowth, workYears + y)
      const div = a.shares * dv
      totalDiv += div
      return { assetId: a.id, symbol: a.symbol, shares: Math.floor(a.shares), value: Math.round(a.shares * pr), dividend: Math.round(div) }
    })

    // Withdraw needed amount: dividends first, then gen, ssf, rmf, pvd, then sell shares
    let left = Math.max(0, need - totalDiv)
    const withdraw = (pool: number) => {
      const t = Math.min(pool, left)
      left -= t
      return pool - t
    }
    gen = withdraw(gen)
    ssf = withdraw(ssf)
    rmf = withdraw(rmf)
    pvd = withdraw(pvd)

    // Sell shares if still needed
    if (left > 0) {
      for (const a of assetState) {
        if (left <= 0) break
        const pr = a.price * Math.pow(1 + a.priceGrowth, workYears + y)
        if (pr > 0) {
          const sell = Math.min(a.shares, Math.ceil(left / pr))
          a.shares -= sell
          left -= sell * pr
        }
      }
    }

    // Recalculate asset values after selling
    const updatedBreakdowns = assetState.map((a) => {
      const pr = a.price * Math.pow(1 + a.priceGrowth, workYears + y)
      return { assetId: a.id, symbol: a.symbol, shares: Math.floor(a.shares), value: Math.round(a.shares * pr), dividend: assetBreakdowns.find(b => b.assetId === a.id)?.dividend || 0 }
    })

    const totalAssetValue = updatedBreakdowns.reduce((s, a) => s + a.value, 0)
    const tot = Math.max(0, pvd + rmf + ssf + gen + totalAssetValue)

    rows.push({
      year: workYears + y,
      age: plan.retire_age + y,
      phase: 'retire',
      salary: 0,
      sideIncome: 0,
      tax: 0,
      freeMonthly: 0,
      pvd: Math.round(pvd),
      rmf: Math.round(rmf),
      ssf: Math.round(ssf),
      generalSavings: Math.round(gen),
      assets: updatedBreakdowns,
      totalWealth: Math.round(tot),
      retireSpendMonthly: Math.round(retMo),
      retireNeedYearly: Math.round(need),
    })
  }

  return rows
}

export function fmt(n: number): string {
  return Math.round(n).toLocaleString('th-TH')
}

export function fmtM(n: number): string {
  return Math.abs(n) >= 1_000_000 ? (n / 1_000_000).toFixed(2) + 'M' : fmt(n)
}
