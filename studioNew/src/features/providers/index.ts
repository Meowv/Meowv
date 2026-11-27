import { onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { ApiError, studioApi } from '@/core/api'
import type { FeatureApp } from '@/app/registry'
import { getLegacyApiBase } from '@/app/capability'
import type {
  DataSource,
  ExchangeRatePayload,
  RemoteState,
  StockPayload,
  TrendingKind,
  TrendingPayload,
  WeatherPayload,
} from './types'

export { isCapabilityEnabled } from '@/app/capability'
export type {
  DataSource,
  ExchangeRatePayload,
  ExchangeRateQuote,
  RemoteState,
  StockPayload,
  StockQuote,
  TrendingItem,
  TrendingKind,
  TrendingPayload,
  WeatherPayload,
} from './types'

// ---------------------------------------------------------------------------
// Icons (ported from FROM/src/utils/icon.ts so the provider layer is self-contained)
// ---------------------------------------------------------------------------

export const ICON_FALLBACK_COLORS = [
  '#6d5bd0',
  '#e6793f',
  '#2f9e9e',
  '#2f7ed8',
  '#c94f7c',
  '#3b9d5a',
  '#8a63d2',
  '#d25b5b',
] as const

function hashString(value: string): number {
  let hash = 0
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0
  }
  return Math.abs(hash)
}

export function initialOf(value: string): string {
  const cleaned = value.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '')
  const first = Array.from(cleaned)[0]
  return first ? first.toLocaleUpperCase() : '?'
}

export function fallbackColor(seed: string): string {
  return ICON_FALLBACK_COLORS[hashString(seed || 'fallback') % ICON_FALLBACK_COLORS.length]!
}

export type IconKind = 'glyph' | 'image' | 'letter'

export interface ResolvedIcon {
  kind: IconKind
  text: string
  src?: string
  color: string
}

export interface IconSource {
  type: string
  title: string
  icon?: string
  iconColor?: string
  url?: string
}

/**
 * Decides how an item's icon renders. When `faviconBaseUrl` is empty (no legacy proxy configured)
 * the deterministic letter fallback is used directly rather than firing a request that will 404.
 */
export function resolveIcon(item: IconSource, faviconBaseUrl = ''): ResolvedIcon {
  const fallbackText = item.title || item.url || 'Untitled'
  const seed = item.url || item.title
  const color = item.iconColor || fallbackColor(seed)

  if (item.type === 'app') {
    return { kind: 'glyph', text: item.icon || '📦', color }
  }

  const custom = item.icon?.trim() ?? ''
  if (custom && !/^https?:\/\//i.test(custom)) {
    return { kind: 'glyph', text: custom, color }
  }
  if (custom) {
    return { kind: 'image', src: custom, text: initialOf(fallbackText), color }
  }
  if (item.url && faviconBaseUrl) {
    const target = `${faviconBaseUrl}${faviconBaseUrl.includes('?') ? '&' : '?'}url=${encodeURIComponent(item.url)}`
    return { kind: 'image', src: target, text: initialOf(fallbackText), color }
  }
  return { kind: 'letter', text: initialOf(fallbackText), color }
}

export function folderPreviewNodes(children: IconSource[]): IconSource[] {
  const out: IconSource[] = []
  const visit = (nodes: IconSource[]): void => {
    for (const node of nodes) {
      if (out.length >= 9) return
      const nested = (node as IconSource & { children?: IconSource[] }).children
      if (node.type === 'folder' && nested) visit(nested)
      else if (node.type === 'app' || node.icon || node.url) out.push(node)
    }
  }
  visit(children)
  return out.slice(0, 9)
}

// ---------------------------------------------------------------------------
// Adapt layer configuration
// ---------------------------------------------------------------------------

/** Full prefix of the legacy favicon proxy, or '' when no legacy base is configured. */
export function getFaviconBaseUrl(): string {
  const base = getLegacyApiBase().trim()
  if (!base) return ''
  return `${base.replace(/\/+$/, '')}/favicon?size=64`
}

/**
 * Called once from bootstrap. The provider layer reads `studioApi` from `@/core/api` directly;
 * this hook exists so the call site can be explicit and tests can control initialisation order.
 */
let configured = false
export function configureProviders(): void {
  configured = true
}

function isConfigured(): boolean {
  return configured || Boolean(studioApi)
}

/** Some API clients return `T`, others `{ data: T }`; normalise both. */
function unwrap<T>(response: unknown): T {
  if (response && typeof response === 'object' && 'data' in response) {
    return (response as { data: T }).data
  }
  return response as T
}

function isUnavailable(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return (error as { code?: string }).code === 'capability_unavailable'
  }
  return false
}

/** Result of a loader: the payload plus where it came from. */
export interface Loaded<T> {
  data: T
  source: DataSource
  /** Present when `source === 'fixture'`, quoting the real failure that triggered the fallback. */
  fallbackReason?: string
}

async function withDevFallback<T>(
  label: string,
  request: (signal: AbortSignal) => Promise<T>,
  loadFixture: (() => Promise<T>) | null,
  signal: AbortSignal,
): Promise<Loaded<T>> {
  try {
    if (!isConfigured()) {
      throw new ApiError('Provider client is not configured.', 0, 'not_configured')
    }
    return { data: await request(signal), source: 'live' }
  } catch (error) {
    if (signal.aborted) throw error

    // Only a development build may substitute sample data, and only when it has some.
    if (import.meta.env.DEV && loadFixture && isUnavailable(error)) {
      const data = await loadFixture()
      const reason = error instanceof Error ? error.message : String(error)
      console.warn(`[providers] ${label} fell back to a development fixture: ${reason}`)
      return { data, source: 'fixture', fallbackReason: reason }
    }

    throw error
  }
}

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

export interface TrendingParams {
  language?: string
  since?: string
}

const TRENDING_PATH: Record<TrendingKind, string> = {
  githubTrending: '/trending/github',
  bilibiliHot: '/trending/bilibili',
  xiaohongshuHot: '/trending/xiaohongshu',
  weiboHot: '/trending/weibo',
  bbcNews: '/trending/bbc',
}

/** Maps the provider response onto the widget shape. Tolerant of both `items` and `data`. */
function normaliseTrending(payload: unknown): TrendingPayload {
  const bag = (payload ?? {}) as Record<string, unknown>
  const raw = Array.isArray(bag.items) ? bag.items : Array.isArray(bag.data) ? (bag.data as unknown[]) : []
  const updatedAt = typeof bag.updated_at === 'string' ? Date.parse(bag.updated_at) : Date.now()

  const items = raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    .map((entry) => ({
      title: String(entry.title ?? entry.name ?? ''),
      url: typeof entry.url === 'string' ? entry.url : undefined,
      meta: typeof entry.meta === 'string' ? entry.meta : typeof entry.hot === 'string' ? entry.hot : undefined,
      extra: typeof entry.language === 'string' ? entry.language : undefined,
    }))
    .filter((item) => item.title !== '')

  return { items, updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now() }
}

export function loadTrending(
  kind: TrendingKind,
  params: TrendingParams,
  signal: AbortSignal,
): Promise<Loaded<TrendingPayload>> {
  const search = new URLSearchParams()
  if (params.language) search.set('language', params.language)
  if (params.since) search.set('since', params.since)
  const query = search.toString()

  return withDevFallback(
    kind,
    async (inner) => {
      const response = await studioApi.legacy.get<unknown>(
        `${TRENDING_PATH[kind]}${query ? `?${query}` : ''}`,
        { anonymous: true, signal: inner },
      )
      return normaliseTrending(unwrap(response))
    },
    import.meta.env.DEV
      ? async () => {
          const { FIXTURE_TRENDING } = await import('./fixtures')
          return { items: FIXTURE_TRENDING[kind], updatedAt: Date.now() }
        }
      : null,
    signal,
  )
}

export function loadWeather(
  city: string,
  unit: 'C' | 'F',
  signal: AbortSignal,
): Promise<Loaded<WeatherPayload>> {
  const search = new URLSearchParams()
  if (city) search.set('city', city)

  return withDevFallback(
    'weather',
    async (inner) => {
      const response = await studioApi.legacy.get<Record<string, unknown>>(
        `/weather${search.toString() ? `?${search}` : ''}`,
        { anonymous: true, signal: inner },
      )
      const bag = unwrap<Record<string, unknown>>(response) ?? {}
      return {
        city: String(bag.city ?? city ?? ''),
        temperature: Number(bag.temperature ?? 0),
        unit: bag.unit === 'F' ? 'F' : unit,
        condition: String(bag.condition ?? ''),
        icon: String(bag.icon ?? '🌤️'),
        humidity: typeof bag.humidity === 'number' ? bag.humidity : undefined,
        windSpeed: typeof bag.wind_speed === 'number' ? bag.wind_speed : undefined,
        updatedAt: Date.now(),
      }
    },
    import.meta.env.DEV
      ? async () => {
          const { FIXTURE_WEATHER } = await import('./fixtures')
          return { ...FIXTURE_WEATHER, unit, city: city || FIXTURE_WEATHER.city }
        }
      : null,
    signal,
  )
}

export interface StockWatchEntry {
  symbol: string
  name: string
  market: 'US' | 'HK' | 'CN'
}

/**
 * Stock quotes are a Defer capability (P2): the new API has no `/finance/stock-quotes`, and the
 * legacy adapter only exposes GET. This loader therefore reports `capability_unavailable` rather
 * than inventing a POST endpoint. In DEV it falls back to a labelled fixture.
 */
export function loadStocks(watchlist: StockWatchEntry[], signal: AbortSignal): Promise<Loaded<StockPayload>> {
  return withDevFallback(
    'stock',
    async () => {
      throw new ApiError('服务端未提供股票行情能力。', 0, 'capability_unavailable')
    },
    import.meta.env.DEV
      ? async () => {
          const { FIXTURE_STOCK } = await import('./fixtures')
          return FIXTURE_STOCK
        }
      : null,
    signal,
  )
}

export interface CurrencyPairInput {
  from: string
  to: string
}

/** Defer capability (P2): no exchange-rate endpoint on the new API. */
export function loadExchangeRate(
  pairs: CurrencyPairInput[],
  signal: AbortSignal,
): Promise<Loaded<ExchangeRatePayload>> {
  return withDevFallback(
    'exchangeRate',
    async () => {
      throw new ApiError('服务端未提供汇率能力。', 0, 'capability_unavailable')
    },
    import.meta.env.DEV
      ? async () => {
          const { FIXTURE_EXCHANGE } = await import('./fixtures')
          return FIXTURE_EXCHANGE
        }
      : null,
    signal,
  )
}

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

/** True when a payload has no rows. */
export function isEmptyPayload(data: unknown): boolean {
  if (data === null || typeof data !== 'object') return false
  const bag = data as { items?: unknown; quotes?: unknown }
  if (Array.isArray(bag.items)) return bag.items.length === 0
  if (Array.isArray(bag.quotes)) return bag.quotes.length === 0
  return false
}

export interface RemoteDataHandle<T> {
  state: Ref<RemoteState<Loaded<T>>>
  source: Ref<DataSource | null>
  refresh: () => void
}

function describeError(error: unknown): string {
  if (isUnavailable(error)) {
    return '数据源未配置：请设置 VITE_LEGACY_API_BASE 指向旧服务或本地静态目录。'
  }
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Unknown error'
}

/**
 * Runs a loader and tracks its state with an `AbortController` per request.
 * Changing `deps` aborts the previous request so a slow stale response cannot overwrite newer state.
 */
export function useRemoteData<T>(
  loader: (signal: AbortSignal) => Promise<Loaded<T>>,
  deps: () => unknown[] = () => [],
  options: { immediate?: boolean } = {},
): RemoteDataHandle<T> {
  const state = shallowRef<RemoteState<Loaded<T>>>({ status: 'idle' })
  const source = ref<DataSource | null>(null)
  let controller: AbortController | null = null

  function run(): void {
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal

    state.value = { status: 'loading' }
    loader(signal)
      .then((loaded) => {
        if (signal.aborted) return
        source.value = loaded.source
        state.value = isEmptyPayload(loaded.data) ? { status: 'empty' } : { status: 'ready', data: loaded }
      })
      .catch((error: unknown) => {
        if (signal.aborted) return
        source.value = null
        state.value = { status: 'error', message: describeError(error) }
      })
  }

  if (options.immediate !== false) run()

  watch(deps, () => run(), { deep: true })

  onBeforeUnmount(() => {
    controller?.abort()
    controller = null
  })

  return { state, source, refresh: run }
}

// ---------------------------------------------------------------------------
// Feature registration (no routes, no nav — library feature only)
// ---------------------------------------------------------------------------

export const providersFeature: FeatureApp = {
  id: 'providers',
  routes: [],
  capability: { state: 'Gate', key: 'remoteWidgets' },
}
