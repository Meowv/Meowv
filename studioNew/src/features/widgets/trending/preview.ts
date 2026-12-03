import type { TrendingPayload } from '@/core/api/types'
import type { TrendingKind } from './types'
import { previewDate } from '../runtime/previewDate'

export function previewTrending(type: TrendingKind, t: (key: string) => string): TrendingPayload {
  const updatedAt = previewDate()
  if (type === 'bilibiliHot') {
    return {
      updatedAt,
      items: [
        { title: t('widget.gallery.sampleVideo'), rank: 1, views: 86000, durationSeconds: 385 },
        { title: 'Studio · 4K', rank: 2, views: 41000, durationSeconds: 246 },
      ],
    }
  }
  if (type === 'weiboHot') {
    return {
      updatedAt,
      items: [
        { title: t('widget.gallery.sampleTopic'), rank: 1, heat: 68000 },
        { title: t('widget.gallery.sampleVideo'), rank: 2, heat: 34000 },
      ],
    }
  }
  return {
    updatedAt,
    period: 'daily',
    items: [
      { title: 'vuejs/core', language: 'TypeScript', stars: 45000, gainedStars: 120 },
      { title: 'vitejs/vite', language: 'TypeScript', stars: 72000, gainedStars: 86 },
      { title: 'python/cpython', language: 'Python', stars: 65000, gainedStars: 54 },
    ],
  }
}
