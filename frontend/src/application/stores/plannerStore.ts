import { create } from 'zustand'
import type { LifePlan, PlanDetail, SpendingAnalysis, MarketPrice } from '@/domain/planner'
import { plannerApi } from '@/infrastructure/api/planner'

interface PlannerState {
  plans: LifePlan[]
  activePlan: PlanDetail | null
  analysis: SpendingAnalysis | null
  marketPrices: Record<string, MarketPrice>
  isLoading: boolean

  fetchPlans: () => Promise<void>
  fetchPlanDetail: (planId: string) => Promise<void>
  fetchAnalysis: (planId: string, lookbackMonths?: number) => Promise<void>
  fetchMarketPrices: (symbols: string[], provider: string, apiKey: string) => Promise<MarketPrice[]>
  clearActivePlan: () => void
}

export const usePlannerStore = create<PlannerState>((set, get) => ({
  plans: [],
  activePlan: null,
  analysis: null,
  marketPrices: {},
  isLoading: false,

  fetchPlans: async () => {
    const { data } = await plannerApi.listPlans()
    set({ plans: data })
  },

  fetchPlanDetail: async (planId: string) => {
    set({ isLoading: true })
    try {
      const { data } = await plannerApi.getPlan(planId)
      set({ activePlan: data })
    } finally {
      set({ isLoading: false })
    }
  },

  fetchAnalysis: async (planId: string, lookbackMonths?: number) => {
    set({ isLoading: true })
    try {
      const { data } = await plannerApi.getAnalysis(planId, {
        lookback_months: lookbackMonths,
      })
      set({ analysis: data })
    } finally {
      set({ isLoading: false })
    }
  },

  fetchMarketPrices: async (symbols: string[], provider: string, apiKey: string) => {
    const { data } = await plannerApi.fetchPrices({
      symbols,
      provider,
      api_key: apiKey,
    })
    const priceMap = { ...get().marketPrices }
    for (const p of data) {
      priceMap[p.symbol] = p
    }
    set({ marketPrices: priceMap })
    return data
  },

  clearActivePlan: () => set({ activePlan: null, analysis: null }),
}))
