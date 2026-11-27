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

export type { TrendingItem, TrendingKind, TrendingPayload, WeatherPayload } from '@/core/api/types'
