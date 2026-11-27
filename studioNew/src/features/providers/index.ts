import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'
import { ApiError, studioApi } from '@/core/api'
import type { FeatureApp } from '@/app/registry'
import type {
  RemoteState,
  TrendingKind,
  TrendingPayload,
  WeatherPayload,
} from './types'

export { isCapabilityEnabled } from '@/app/capability'
export type {
  RemoteState,
  TrendingItem,
  TrendingKind,
  TrendingPayload,
  WeatherPayload,
} from './types'

export {
  ICON_FALLBACK_COLORS,
  fallbackColor,
  folderPreviewNodes,
  getFaviconBaseUrl,
  initialOf,
  resolveIcon,
} from './icons'
export type { IconKind, IconSource, ResolvedIcon } from './icons'
export { useSiteIcon } from './useSiteIcon'

// ---------------------------------------------------------------------------
// Loaders
// ---------------------------------------------------------------------------

export interface TrendingParams {
  language?: string
  since?: string
}

const OTHER_TRENDING_FEEDS = {
  bilibiliHot: 'bilibili',
  bbcNews: 'bbc',
} as const

export async function loadTrending(
  kind: TrendingKind,
  params: TrendingParams,
  signal: AbortSignal,
): Promise<TrendingPayload> {
  let data: TrendingPayload
  if (kind === 'githubTrending') {
    data = await studioApi.trending.github(params, signal)
  } else if (kind === 'weiboHot') {
    data = await studioApi.trending.weibo(signal)
  } else {
    data = await studioApi.trending.list(OTHER_TRENDING_FEEDS[kind], signal)
  }

  if (!data || !Array.isArray(data.items) || data.items.some(item => !item || typeof item.title !== 'string') ||
    !Number.isFinite(data.updatedAt) || data.updatedAt <= 0 || data.updatedAt > 8.64e15) {
    throw new ApiError('Invalid trending response.', 502, 'trending_unavailable')
  }
  return data
}

export async function loadWeather(
  city: string,
  language: 'zh' | 'en',
  unit: 'C' | 'F',
  signal: AbortSignal,
): Promise<WeatherPayload> {
  const data = await studioApi.weather.get(city, language, unit, signal)
  if (!data || !Number.isFinite(data.temperature) || data.unit !== unit ||
    !Number.isFinite(data.updatedAt) || data.updatedAt <= 0 ||
    typeof data.city !== 'string' || typeof data.condition !== 'string' || typeof data.icon !== 'string') {
    throw new ApiError('Invalid weather response.', 502, 'weather_unavailable')
  }
  return data
}

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

/** True when a payload has no rows. */
export function isEmptyPayload(data: unknown): boolean {
  if (data === null || typeof data !== 'object') return false
  const { items } = data as { items?: unknown }
  return Array.isArray(items) && items.length === 0
}

export interface RemoteDataHandle<T> {
  state: Ref<RemoteState<T>>
  refresh: () => void
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Unknown error'
}

/**
 * Runs a loader and tracks its state with an `AbortController` per request.
 * Changing `deps` aborts the previous request so a slow stale response cannot overwrite newer state.
 */
export function useRemoteData<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: () => unknown[] = () => [],
  options: { immediate?: boolean } = {},
): RemoteDataHandle<T> {
  const state = shallowRef<RemoteState<T>>({ status: 'idle' })
  let controller: AbortController | null = null

  function run(): void {
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal

    state.value = { status: 'loading' }
    loader(signal)
      .then((data) => {
        if (signal.aborted) return
        state.value = isEmptyPayload(data) ? { status: 'empty' } : { status: 'ready', data }
      })
      .catch((error: unknown) => {
        if (signal.aborted) return
        state.value = { status: 'error', message: describeError(error) }
      })
  }

  if (options.immediate !== false) run()

  watch(deps, () => run(), { deep: true })

  onBeforeUnmount(() => {
    controller?.abort()
    controller = null
  })

  return { state, refresh: run }
}

// ---------------------------------------------------------------------------
// Feature registration (no routes, no nav — library feature only)
// ---------------------------------------------------------------------------

export const providersFeature: FeatureApp = {
  id: 'providers',
  routes: [],
  capability: { state: 'Gate', key: 'remoteWidgets' },
}
