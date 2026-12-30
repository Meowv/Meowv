import { ApiError, meowvOSApi } from '@/core/api';
import type { WeatherPayload } from '@/core/api/types';
import type { WeatherLocationOption } from '@/domain/widget';
import { isWeatherReading } from './weatherReading';

export async function loadWeather(
  location: string | WeatherLocationOption,
  language: 'zh' | 'en',
  signal: AbortSignal,
): Promise<WeatherPayload> {
  const data = await meowvOSApi.weather.get(location, language, 'C', signal);
  if (!isWeatherReading(data, 'C')) {
    throw new ApiError('Invalid weather response.', 502, 'weather_invalid_response');
  }
  return data;
}
