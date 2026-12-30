import { ApiError, meowvOSApi } from '@/core/api';
import type { WeiboHotPayload } from '@/core/api/types';

export async function loadWeiboHot(signal: AbortSignal): Promise<WeiboHotPayload> {
  const data = await meowvOSApi.weibo.hot(signal);
  if (
    !data ||
    !Array.isArray(data.items) ||
    data.items.some((item) => !item || typeof item.title !== 'string') ||
    !Number.isFinite(data.updatedAt) ||
    data.updatedAt <= 0 ||
    data.updatedAt > 8.64e15
  ) {
    throw new ApiError('Invalid weibo hot response.', 502, 'weibo_hot_unavailable');
  }
  return data;
}
