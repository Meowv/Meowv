import { ApiError, studioApi } from '@/core/api'
import type { TrendingPayload } from '@/core/api/types'
import type { TrendingKind } from './types'

interface TrendingParams {
  language?: string
  since?: string
}

const OTHER_TRENDING_FEEDS = {
  bilibiliHot: 'bilibili',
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
