/**
 * Shared shapes for remote widget data.
 *
 * `RemoteState` is deliberately a discriminated union rather than `{ data, loading, error }`:
 * with three independent booleans it is possible to render "loading and ready and error" at once,
 * which is exactly how a stale-spinner-after-navigation bug happens. One state at a time.
 */

export type RemoteState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'empty' }
  | { status: 'error'; message: string }

/**
 * Where the rendered data came from. Surfaced in the UI so a fixture is never mistaken for live.
 *
 *   - `live`: fetched from the configured legacy provider (Adapt).
 *   - `local`: served from a local static source.
 *   - `fixture`: development-only sample data, always labelled `SAMPLE` in the UI.
 *   - `unavailable`: no provider configured; the UI must show an explicit hint.
 */
export type DataSource = 'live' | 'local' | 'unavailable' | 'fixture'

export type { TrendingItem, TrendingPayload, WeatherPayload } from '@/core/api/types'

export interface StockQuote {
  symbol: string
  name: string
  price: number
  change: number
  changePercent: number
  market: 'US' | 'HK' | 'CN'
}

export interface StockPayload {
  quotes: StockQuote[]
  updatedAt: number
}

export interface ExchangeRateQuote {
  from: string
  to: string
  rate: number
  changePercent?: number
}

export interface ExchangeRatePayload {
  quotes: ExchangeRateQuote[]
  updatedAt: number
}

export type TrendingKind = 'githubTrending' | 'bilibiliHot' | 'xiaohongshuHot' | 'weiboHot' | 'bbcNews'
export type LegacyTrendingKind = Exclude<TrendingKind, 'githubTrending' | 'weiboHot'>
