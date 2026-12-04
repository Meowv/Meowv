import type { TrendingPayload } from '@/core/api/types'
import { previewDate } from '../runtime/previewDate'

export function previewTrending(t: (key: string) => string): TrendingPayload {
  return {
    updatedAt: previewDate(),
    items: [
      { title: t('widget.gallery.sampleTopic'), rank: 1, heat: 68000 },
      { title: t('widget.gallery.sampleVideo'), rank: 2, heat: 34000 },
    ],
  }
}
