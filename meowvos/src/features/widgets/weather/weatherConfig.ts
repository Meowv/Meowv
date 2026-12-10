import type { WeatherConfig, WeatherLocationOption } from '@/domain/widget';

const details = ['admin1', 'admin2', 'country', 'countryCode', 'timezone'] as const;
const locationKeys = new Set(['id', 'name', 'latitude', 'longitude', ...details]);

function text(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    !/\p{Cc}/u.test(value)
  );
}

function coordinate(value: unknown, bound: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= bound;
}

export function isWeatherLocationOption(value: unknown): value is WeatherLocationOption {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const location = value as Record<string, unknown>;
  return (
    Object.keys(location).every((key) => locationKeys.has(key)) &&
    typeof location.id === 'number' &&
    Number.isSafeInteger(location.id) &&
    location.id > 0 &&
    location.id <= 2147483647 &&
    text(location.name, 120) &&
    coordinate(location.latitude, 90) &&
    coordinate(location.longitude, 180) &&
    details.every((key) => location[key] === undefined || text(location[key], 160)) &&
    (location.countryCode === undefined || /^[a-z]{2}$/i.test(String(location.countryCode)))
  );
}

export function weatherLocationMode(config?: {
  locationMode?: unknown;
  location?: unknown;
  city?: unknown;
}): 'auto' | 'manual' {
  if (config?.locationMode === 'auto' || config?.locationMode === 'manual')
    return config.locationMode;
  return isWeatherLocationOption(config?.location) ||
    (typeof config?.city === 'string' && config.city.trim())
    ? 'manual'
    : 'auto';
}

export function weatherQuery(config?: WeatherConfig): string | WeatherLocationOption {
  if (weatherLocationMode(config) === 'auto') return '';
  return isWeatherLocationOption(config?.location) ? config.location : (config?.city?.trim() ?? '');
}

export function weatherBackupError(config: Record<string, unknown>): string | undefined {
  if (config.unit !== undefined && config.unit !== 'C' && config.unit !== 'F') return 'unit';
  if (
    config.locationMode !== undefined &&
    config.locationMode !== 'manual' &&
    config.locationMode !== 'auto'
  )
    return 'locationMode';
  if (config.location !== undefined && !isWeatherLocationOption(config.location)) return 'location';
  if (config.locationMode === 'manual' && !config.location) return 'location';
  return undefined;
}
