import type { TrendingPayload, WeatherPayload } from '@/features/providers'
import type { WidgetType } from '@/types/desktop'

export function previewDate(): number {
  return new Date(2025, 5, 16, 12, 30).getTime()
}

export function previewWeather(t: (key: string) => string): WeatherPayload {
  return {
    city: t('widget.gallery.sampleCity'),
    condition: t('widget.gallery.sampleWeather'),
    temperature: 24,
    low: 20,
    high: 27,
    icon: '☀️',
    unit: 'C',
    humidity: 54,
    windSpeed: 12,
    feelsLike: 25,
    updatedAt: previewDate(),
    stale: false,
  }
}

export function previewTrending(type: WidgetType | undefined, t: (key: string) => string): TrendingPayload {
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
