import type {
  ExchangeRatePayload,
  StockPayload,
} from './types'

/**
 * Development-only sample payloads.
 *
 * Rules this file exists to enforce:
 *   • They are loaded through a **dynamic import guarded by `import.meta.env.DEV`**, so the
 *     production bundle contains neither the data nor the module.
 *   • Every consumer labels the result as a fixture in the UI. A sample temperature must never be
 *     presented as live weather.
 *   • They are *shaped like* the real responses, so swapping to the real provider changes nothing
 *     in the components.
 *
 * The numbers are obviously synthetic on purpose (a plausible 23°C would be indistinguishable from
 * real data in a screenshot).
 */

const NOW = Date.now()

export const FIXTURE_STOCK: StockPayload = {
  quotes: [
    { symbol: 'SAMPLE.SS', name: '示例股票 A', price: 100.0, change: 1.2, changePercent: 1.21, market: 'CN' },
    { symbol: 'SAMPLE.HK', name: '示例股票 B', price: 55.5, change: -0.6, changePercent: -1.07, market: 'HK' },
  ],
  updatedAt: NOW,
}

export const FIXTURE_EXCHANGE: ExchangeRatePayload = {
  quotes: [
    { from: 'USD', to: 'CNY', rate: 7.1, changePercent: 0.12 },
    { from: 'EUR', to: 'CNY', rate: 7.8, changePercent: -0.05 },
  ],
  updatedAt: NOW,
}

/** Shown next to fixture data so it can never be mistaken for live output. */
export const FIXTURE_LABEL = 'SAMPLE'
