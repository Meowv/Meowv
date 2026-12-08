import type { WeatherPayload } from '@/core/api/types';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function timestamp(value: unknown): value is number {
  return finite(value) && value > 0 && value <= 8.64e15;
}

function date(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function optionalNumbers(
  object: Record<string, unknown>,
  keys: readonly string[],
  nullable = false,
): boolean {
  return keys.every(
    (key) => object[key] === undefined || (nullable && object[key] === null) || finite(object[key]),
  );
}

function optionalCode(value: unknown): boolean {
  return value == null || (finite(value) && Number.isInteger(value) && value >= 0);
}

function optionalRows(
  value: unknown,
  max: number,
  predicate: (row: Record<string, unknown>) => boolean,
): boolean {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.length <= max &&
      value.every((row: unknown) => record(row) && predicate(row)))
  );
}

export function isWeatherReading(value: unknown, unit: 'C' | 'F'): value is WeatherPayload {
  if (
    !record(value) ||
    (unit !== 'C' && unit !== 'F') ||
    value.unit !== unit ||
    !finite(value.temperature) ||
    !timestamp(value.updatedAt) ||
    typeof value.city !== 'string' ||
    typeof value.condition !== 'string' ||
    typeof value.icon !== 'string' ||
    typeof value.stale !== 'boolean' ||
    !optionalNumbers(value, [
      'humidity',
      'windSpeed',
      'windDirection',
      'precipitation',
      'feelsLike',
      'low',
      'high',
    ]) ||
    !optionalNumbers(
      value,
      ['windGusts', 'surfacePressure', 'seaLevelPressure', 'visibility', 'dewPoint', 'cloudCover'],
      true,
    )
  )
    return false;

  if (
    (value.schemaVersion !== undefined && value.schemaVersion !== 2) ||
    (value.fetchedAt !== undefined && !timestamp(value.fetchedAt)) ||
    (value.weatherCode !== undefined &&
      (value.weatherCode === null || !optionalCode(value.weatherCode))) ||
    (value.isDay !== undefined && typeof value.isDay !== 'boolean') ||
    (value.windSpeedUnit !== undefined && value.windSpeedUnit !== 'm/s')
  )
    return false;

  const { location, airQuality } = value;
  if (
    location !== undefined &&
    (!record(location) ||
      typeof location.name !== 'string' ||
      !finite(location.latitude) ||
      Math.abs(location.latitude) > 90 ||
      !finite(location.longitude) ||
      Math.abs(location.longitude) > 180 ||
      typeof location.timezone !== 'string' ||
      !finite(location.utcOffsetSeconds) ||
      Math.abs(location.utcOffsetSeconds) > 86400 ||
      (location.countryCode !== undefined && typeof location.countryCode !== 'string') ||
      !['manual', 'ip', 'fallback'].some((source) => source === location.source))
  )
    return false;
  if (
    airQuality !== undefined &&
    (!record(airQuality) ||
      !finite(airQuality.aqi) ||
      airQuality.aqi < 0 ||
      (airQuality.standard !== 'US' && airQuality.standard !== 'EU') ||
      !timestamp(airQuality.updatedAt) ||
      typeof airQuality.stale !== 'boolean' ||
      !optionalNumbers(airQuality, ['pm25', 'pm10']))
  )
    return false;

  return (
    optionalRows(
      value.hourly,
      240,
      (row) =>
        timestamp(row.time) &&
        optionalCode(row.weatherCode) &&
        (row.isDay === undefined || typeof row.isDay === 'boolean') &&
        optionalNumbers(
          row,
          [
            'temperature',
            'precipitationProbability',
            'precipitation',
            'uvIndex',
            'windSpeed',
            'windDirection',
            'windGusts',
            'humidity',
            'feelsLike',
          ],
          true,
        ),
    ) &&
    optionalRows(
      value.daily,
      10,
      (row) =>
        date(row.date) &&
        optionalCode(row.weatherCode) &&
        (row.sunrise === undefined || timestamp(row.sunrise)) &&
        (row.sunset === undefined || timestamp(row.sunset)) &&
        (row.moonrise == null || timestamp(row.moonrise)) &&
        (row.moonset == null || timestamp(row.moonset)) &&
        (row.moonPhase == null ||
          (finite(row.moonPhase) && row.moonPhase >= 0 && row.moonPhase <= 1)) &&
        optionalNumbers(
          row,
          [
            'low',
            'high',
            'precipitationProbability',
            'precipitation',
            'uvIndexMax',
            'windSpeedMax',
            'windGustsMax',
          ],
          true,
        ),
    )
  );
}
