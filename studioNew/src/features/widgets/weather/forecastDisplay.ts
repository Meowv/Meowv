import type { WeatherPayload } from '@/core/api/types';
import { weatherIconFromCode } from '@/shared/icons';

const HOUR_MS = 60 * 60 * 1000;

export function degrees(value?: number | null): string {
  return value == null ? '—' : `${Math.round(value)}°`;
}

export function upcomingHours(data: WeatherPayload) {
  return (data.hourly ?? [])
    .filter(({ time }) => time >= data.updatedAt)
    .sort((a, b) => a.time - b.time);
}

export function forecastDays(data: WeatherPayload) {
  const offset = (data.location?.utcOffsetSeconds ?? 0) * 1000;
  const localTime = new Date(data.updatedAt + offset);
  const today = localTime.toISOString().slice(0, 10);
  return (data.daily ?? [])
    .filter(({ date }) => date > today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function forecastHour(time: number, location: WeatherPayload['location']): number {
  if (location) {
    try {
      return Number(
        new Intl.DateTimeFormat('en', {
          hour: 'numeric',
          hourCycle: 'h23',
          timeZone: location.timezone,
        }).format(time),
      );
    } catch {
      return new Date(time + location.utcOffsetSeconds * 1000).getUTCHours();
    }
  }
  return new Date(time).getUTCHours();
}

export function precipitationHint(
  data: WeatherPayload,
): { key: string; params?: Record<string, number> } | undefined {
  const hours = upcomingHours(data).filter(({ time }) => time < data.updatedAt + 24 * HOUR_MS);
  const first = hours.find(({ precipitationProbability }) => (precipitationProbability ?? 0) >= 50);
  if (first?.precipitationProbability != null) {
    const hoursUntil = Math.ceil((first.time - data.updatedAt) / HOUR_MS);
    return {
      key: 'widget.weather.rainIn',
      params: {
        hours: Math.max(1, hoursUntil),
        probability: Math.round(first.precipitationProbability),
      },
    };
  }
  const tomorrow = forecastDays(data)[0]?.precipitationProbability;
  if (tomorrow != null && tomorrow >= 50) {
    return { key: 'widget.weather.rainTomorrow', params: { probability: Math.round(tomorrow) } };
  }
  return hours.some(({ precipitationProbability }) => precipitationProbability != null) ||
    tomorrow != null
    ? { key: 'widget.weather.littleRain' }
    : undefined;
}

export function weatherHint(data: WeatherPayload): string | undefined {
  const icons = [
    data.weatherCode,
    ...upcomingHours(data)
      .slice(0, 6)
      .map(({ weatherCode }) => weatherCode),
  ].map((code) => weatherIconFromCode(code));
  if (icons.includes('thunderstorm')) return 'widget.weather.hintThunder';
  if (icons.includes('freezing-rain')) return 'widget.weather.hintIce';
  if (icons.includes('fog')) return 'widget.weather.hintFog';
  return undefined;
}

export function windLevel(speed: number): number {
  const thresholds = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  return thresholds.filter((threshold) => speed >= threshold).length;
}
