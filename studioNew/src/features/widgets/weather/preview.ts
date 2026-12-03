import type { WeatherPayload } from '@/core/api/types'
import { previewDate } from '../runtime/previewDate'

export function previewWeather(t: (key: string) => string): WeatherPayload {
  return {
    city: t('widget.gallery.sampleCity'),
    condition: t('widget.gallery.sampleWeather'),
    temperature: 24,
    low: 20,
    high: 27,
    icon: 'clear-day',
    unit: 'C',
    humidity: 54,
    windSpeed: 12,
    feelsLike: 25,
    updatedAt: previewDate(),
    stale: false,
  }
}
