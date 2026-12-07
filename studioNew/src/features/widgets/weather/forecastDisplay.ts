import type { WeatherPayload } from '@/core/api/types';
import { weatherIconFromCode } from '@/shared/icons';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
type Location = WeatherPayload['location'];
type Unit = WeatherPayload['unit'];

export function degrees(value?: number | null, unit: Unit = 'C', includeUnit = false): string {
  if (value == null) return '—';
  return `${Math.round(unit === 'F' ? (value * 9) / 5 + 32 : value)}°${includeUnit ? unit : ''}`;
}

export function upcomingHours(data: WeatherPayload, now: number) {
  return (data.hourly ?? []).filter(({ time }) => time > now).sort((a, b) => a.time - b.time);
}

function formatInLocation(
  time: number,
  location: Location,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): string {
  if (location?.timezone) {
    try {
      return new Intl.DateTimeFormat(locale, { ...options, timeZone: location.timezone }).format(
        time,
      );
    } catch {
      // A cached reading can outlive support for a provider time zone.
    }
  }
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    time + (location?.utcOffsetSeconds ?? 0) * 1000,
  );
}

export function localDate(time: number, location: Location): string {
  return formatInLocation(time, location, 'sv-SE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export function nextDate(date: string): string {
  return new Date(Date.parse(date) + DAY_MS).toISOString().slice(0, 10);
}

export function forecastDays(data: WeatherPayload, today: string) {
  return (data.daily ?? [])
    .filter(({ date }) => date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function forecastHour(time: number, location: Location): number {
  return Number(formatInLocation(time, location, 'en', { hour: 'numeric', hourCycle: 'h23' }));
}

export function localTime(
  time: number,
  location: Location,
  locale: string,
  withDate = false,
): string {
  return formatInLocation(time, location, locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(withDate ? { month: 'numeric', day: 'numeric' } : {}),
  });
}

function precipitationType(code?: number | null): 'rain' | 'snow' | 'precipitation' {
  const icon = weatherIconFromCode(code);
  if (icon === 'snow') return 'snow';
  if (['drizzle', 'rain', 'freezing-rain', 'thunderstorm'].includes(icon)) return 'rain';
  return 'precipitation';
}

type Hint = { key: string; params?: Record<string, string | number> };

export function precipitationHint(
  data: WeatherPayload,
  now: number,
  today: string,
  observedNow: boolean,
): Hint | undefined {
  const hours = upcomingHours(data, now).filter(({ time }) => time < now + 6 * HOUR_MS);
  if (
    (observedNow && weatherIconFromCode(data.weatherCode) === 'thunderstorm') ||
    hours.some(({ weatherCode }) => weatherIconFromCode(weatherCode) === 'thunderstorm')
  )
    return { key: 'widget.weather.hintThunder' };

  const currentType = precipitationType(data.weatherCode);
  if (observedNow && ((data.precipitation ?? 0) > 0 || currentType !== 'precipitation'))
    return { key: `widget.weather.${currentType}Now` };

  const first = hours.find(({ precipitationProbability }) => (precipitationProbability ?? 0) >= 50);
  if (first?.precipitationProbability != null) {
    const hoursUntil = Math.ceil((first.time - now) / HOUR_MS);
    const type = precipitationType(first.weatherCode);
    return {
      key: `widget.weather.${type}${hoursUntil <= 1 ? 'Soon' : 'In'}`,
      params: { hours: hoursUntil, probability: Math.round(first.precipitationProbability) },
    };
  }

  const tomorrow = data.daily?.find(({ date }) => date === nextDate(today));
  if (tomorrow?.precipitationProbability != null && tomorrow.precipitationProbability >= 50) {
    return {
      key: `widget.weather.${precipitationType(tomorrow.weatherCode)}Tomorrow`,
      params: { probability: Math.round(tomorrow.precipitationProbability) },
    };
  }
  return undefined;
}

export function weatherTrend(
  data: WeatherPayload,
  now: number,
  today: string,
  observedNow: boolean,
): Hint | undefined {
  const precipitation = precipitationHint(data, now, today, observedNow);
  if (precipitation) return precipitation;

  const hours = upcomingHours(data, now).slice(0, 6);
  const temperatures = hours.flatMap(({ temperature }) =>
    temperature == null ? [] : [temperature],
  );
  const from = temperatures[0];
  const to = temperatures.at(-1);
  if (from != null && to != null && Math.abs(to - from) >= 3)
    return { key: to > from ? 'widget.weather.warming' : 'widget.weather.cooling' };

  const day = data.daily?.find(({ date }) => date === today);
  if (day?.weatherCode != null && day.weatherCode >= 0 && day.weatherCode <= 3)
    return { key: `widget.weather.dayCondition${day.weatherCode}` };

  if (hours.some(({ precipitationProbability }) => precipitationProbability != null))
    return { key: 'widget.weather.littleRain' };
}

export function windLevel(speed: number): number {
  const thresholds = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  return thresholds.filter((threshold) => speed >= threshold).length;
}

export function windDirection(angle: number): number {
  return ((Math.round(angle / 45) % 8) + 8) % 8;
}

export function temperatureColor(value: number): string {
  if (value < 0) return '#8cb9ff';
  if (value < 10) return '#63b9e9';
  if (value < 20) return '#75ccaa';
  if (value < 30) return '#f2d16b';
  if (value < 35) return '#f0a15b';
  return '#ed7563';
}
