import { ApiError, studioApi } from '@/core/api'
import type { TrendingPayload } from '@/core/api/types'

export async function loadTrending(signal: AbortSignal): Promise<TrendingPayload> {
  const data = await studioApi.trending.weibo(signal)
  if (!data || !Array.isArray(data.items) || data.items.some(item => !item || typeof item.title !== 'string') ||
    !Number.isFinite(data.updatedAt) || data.updatedAt <= 0 || data.updatedAt > 8.64e15) {
    throw new ApiError('Invalid trending response.', 502, 'trending_unavailable')
  }
  return data
}
