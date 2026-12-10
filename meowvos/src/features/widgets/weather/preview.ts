import type { WeatherPayload } from '@/core/api/types';
import { previewDate } from '../runtime/previewDate';

const hourMs = 60 * 60 * 1000;

export function previewWeather(t: (key: string) => string): WeatherPayload {
  const updatedAt = previewDate();
  const offset = 8 * hourMs;
  const localDay = new Date(updatedAt + offset).setUTCHours(0, 0, 0, 0);
  const city = t('widget.gallery.sampleCity');
  return {
    schemaVersion: 2,
    city,
    condition: t('widget.gallery.sampleWeather'),
    temperature: 24,
    low: 20,
    high: 27,
    icon: 'fog',
    weatherCode: 45,
    isDay: true,
    unit: 'C',
    humidity: 54,
    windSpeed: 3.4,
    windDirection: 45,
    windSpeedUnit: 'm/s',
    feelsLike: 25,
    updatedAt,
    stale: false,
    location: {
      name: city,
      latitude: 31.23,
      longitude: 121.47,
      timezone: 'Asia/Shanghai',
      utcOffsetSeconds: offset / 1000,
      source: 'ip',
    },
    hourly: [24, 25, 26, 26, 25, 24, 23, 22].map((temperature, index) => ({
      time: Math.ceil(updatedAt / hourMs) * hourMs + index * hourMs,
      temperature,
      weatherCode: [0, 1, 2, 3, 61, 61, 2, 1][index],
      isDay: true,
      precipitationProbability: [5, 10, 15, 30, 70, 85, 20, 10][index],
    })),
    daily: [20, 21, 18, 17, 16, 19, 20, 22, 23, 21].map((low, index) => ({
      date: new Date(localDay + index * 24 * hourMs).toISOString().slice(0, 10),
      weatherCode: [0, 61, 61, 3, 2, 2, 0, 1, 1, 61][index],
      low,
      high: low + (index % 3) + 6,
      precipitationProbability: index === 1 ? 85 : 10,
      sunrise: localDay - offset + (index * 24 + 5.75) * hourMs,
      sunset: localDay - offset + (index * 24 + 19) * hourMs,
    })),
    airQuality: { standard: 'US', aqi: 42, pm25: 10, pm10: 24, updatedAt, stale: false },
  };
}
