import { apiClient } from './client'
import type {
  LifePlan,
  InvestmentAsset,
  Goal,
  PlanDetail,
  MarketPrice,
  SpendingAnalysis,
} from '@/domain/planner'

export const plannerApi = {
  // Plans
  listPlans: () => apiClient.get<LifePlan[]>('/planner/plans'),
  getPlan: (id: string) => apiClient.get<PlanDetail>(`/planner/plans/${id}`),
  createPlan: (data: object) => apiClient.post<LifePlan>('/planner/plans', data),
  updatePlan: (id: string, data: object) => apiClient.patch<LifePlan>(`/planner/plans/${id}`, data),
  deletePlan: (id: string) => apiClient.delete(`/planner/plans/${id}`),

  // Assets
  createAsset: (planId: string, data: object) =>
    apiClient.post<InvestmentAsset>(`/planner/plans/${planId}/assets`, data),
  updateAsset: (planId: string, assetId: string, data: object) =>
    apiClient.patch<InvestmentAsset>(`/planner/plans/${planId}/assets/${assetId}`, data),
  deleteAsset: (planId: string, assetId: string) =>
    apiClient.delete(`/planner/plans/${planId}/assets/${assetId}`),

  // Goals
  createGoal: (planId: string, data: object) =>
    apiClient.post<Goal>(`/planner/plans/${planId}/goals`, data),
  updateGoal: (planId: string, goalId: string, data: object) =>
    apiClient.patch<Goal>(`/planner/plans/${planId}/goals/${goalId}`, data),
  deleteGoal: (planId: string, goalId: string) =>
    apiClient.delete(`/planner/plans/${planId}/goals/${goalId}`),

  // Spending analysis
  getAnalysis: (planId: string, params?: { lookback_months?: number }) =>
    apiClient.get<SpendingAnalysis>(`/planner/plans/${planId}/analysis`, { params }),

  // Market prices
  fetchPrices: (data: { symbols: string[]; exchange?: string; provider?: string; api_key?: string }) =>
    apiClient.post<MarketPrice[]>('/planner/market-prices', data),
  getCachedPrice: (symbol: string, exchange?: string) =>
    apiClient.get<MarketPrice | null>(`/planner/market-prices/${symbol}`, { params: { exchange } }),

  // Symbol lookup (yfinance)
  lookupSymbol: (symbol: string, exchange?: string) =>
    apiClient.get<{ symbol: string; name: string; exchange: string; price: number; dividend_per_share: number | null; currency: string | null; sector: string | null } | null>(
      `/planner/symbol-lookup/${symbol}`, { params: { exchange } },
    ),
}
