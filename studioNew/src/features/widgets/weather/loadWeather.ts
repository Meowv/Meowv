import { ApiError, studioApi } from '@/core/api'
import type { WeatherPayload } from '@/core/api/types'
import { isWeatherReading } from './weatherReading'

export async function loadWeather(
  city: string,
  language: 'zh' | 'en',
  unit: 'C' | 'F',
  signal: AbortSignal,
): Promise<WeatherPayload> {
  const data = await studioApi.weather.get(city, language, unit, signal)
  if (!isWeatherReading(data, unit)) {
    throw new ApiError('Invalid weather response.', 502, 'weather_unavailable')
  }
  return data
}
