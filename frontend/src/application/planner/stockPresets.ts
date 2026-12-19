import type { StockPreset } from '@/domain/planner'

/** Thai SET stock presets for quick-add. Prices are reference only. */
export const STOCK_PRESETS: StockPreset[] = [
  { symbol: 'SCB', name: 'SCB X', price: 136, dividend: 11.28 },
  { symbol: 'KBANK', name: 'กสิกรไทย', price: 189, dividend: 10.5 },
  { symbol: 'KTB', name: 'กรุงไทย', price: 28.5, dividend: 2.24 },
  { symbol: 'BBL', name: 'กรุงเทพ', price: 157, dividend: 9.0 },
  { symbol: 'TISCO', name: 'ทิสโก้', price: 111, dividend: 8.5 },
  { symbol: 'PTT', name: 'ปตท.', price: 30, dividend: 1.8 },
  { symbol: 'CPALL', name: 'ซีพี ออลล์', price: 52, dividend: 1.2 },
  { symbol: 'AOT', name: 'ท่าอากาศยาน', price: 60, dividend: 0.65 },
  { symbol: 'GULF', name: 'กัลฟ์', price: 42, dividend: 0.6 },
  { symbol: 'BDMS', name: 'บำรุงราษฎร์', price: 27, dividend: 0.55 },
]

/** Thai ETF presets. */
export const ETF_PRESETS: StockPreset[] = [
  { symbol: 'TDEX', name: 'ThaiDEX SET50 ETF', price: 35, dividend: 0.5 },
  { symbol: 'ENGY', name: 'ThaiDEX Energy ETF', price: 12, dividend: 0.3 },
  { symbol: 'GLD', name: 'ThaiDEX Gold ETF', price: 9, dividend: 0 },
  { symbol: '1AMSET50', name: 'ONEAM SET50 ETF', price: 32, dividend: 0.4 },
  { symbol: 'CHINA', name: 'KT-CHINA ETF', price: 8, dividend: 0 },
  { symbol: 'EBANK', name: 'ThaiDEX Banking ETF', price: 15, dividend: 0.6 },
]

/** Thai REIT presets. */
export const REIT_PRESETS: StockPreset[] = [
  { symbol: 'CPNREIT', name: 'CPN Retail REIT', price: 22, dividend: 1.0 },
  { symbol: 'LHHOTEL', name: 'LH Hotel REIT', price: 10, dividend: 0.7 },
  { symbol: 'DIF', name: 'Digital Infra Fund', price: 11, dividend: 0.85 },
  { symbol: 'FTREIT', name: 'Frasers Property REIT', price: 9, dividend: 0.6 },
]
