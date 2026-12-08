import type { WeatherLocation, WeatherPayload } from '@/core/api/types';
import { weatherIcon, weatherIconFromCode } from '@/shared/icons';

export const weatherSceneTints = {
  sun: '#73c7df',
  night: '#6962af',
  'night-cloud': '#8493b3',
  cloud: '#97afc3',
  overcast: '#7393a7',
  drizzle: '#6d9eba',
  rain: '#4e8aa9',
  storm: '#876fb1',
  snow: '#b9d6ed',
  fog: '#a4b9c4',
} as const;

export type WeatherScene = keyof typeof weatherSceneTints;

export function readingIcon(reading: WeatherPayload) {
  return reading.weatherCode === undefined
    ? weatherIcon(reading.icon, reading.condition)
    : weatherIconFromCode(reading.weatherCode, reading.isDay);
}

export function sceneFor(reading?: WeatherPayload): WeatherScene {
  if (!reading) return 'overcast';
  switch (readingIcon(reading)) {
    case 'clear-day':
      return 'sun';
    case 'clear-night':
      return 'night';
    case 'partly-cloudy-night':
      return 'night-cloud';
    case 'partly-cloudy':
      return 'cloud';
    case 'drizzle':
      return 'drizzle';
    case 'rain':
    case 'freezing-rain':
      return 'rain';
    case 'thunderstorm':
      return 'storm';
    case 'sleet':
    case 'snow':
      return 'snow';
    case 'fog':
      return 'fog';
    default:
      return reading.isDay === false ? 'night-cloud' : 'overcast';
  }
}

export function weatherLocationLabel(source: WeatherLocation['source'] | undefined) {
  if (source === 'fallback') return 'weatherApp.fallback';
  if (source === 'ip') return 'weatherApp.ipLocation';
  return 'weatherApp.myLocation';
}
