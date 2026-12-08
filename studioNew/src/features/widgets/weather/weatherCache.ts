import type { ScopedStorage } from '@/core/storage/scopedStorage'
import type { WeatherPayload } from '@/core/api/types'

import { isWeatherReading } from './weatherReading'

const KEY = 'weather-readings-v2'
const LEGACY_KEY = 'weather-readings'
const MAX_ENTRIES = 32
const MAX_STALE_MS = 6 * 60 * 60 * 1000
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000
const writes = new WeakMap<ScopedStorage, Promise<void>>()

export function isRecentWeather(reading: WeatherPayload): boolean {
  const age = Date.now() - reading.updatedAt
  return age >= -CLOCK_TOLERANCE_MS && age < MAX_STALE_MS
}

async function entries(storage: ScopedStorage, key = KEY): Promise<Record<string, WeatherPayload>> {
  const record = await storage.getJson<Record<string, WeatherPayload>>(key).catch(() => null)
  return record && typeof record === 'object' && !Array.isArray(record) ? record : {}
}

export async function readWeatherCache(
  storage: ScopedStorage,
  key: string,
  unit: 'C' | 'F',
): Promise<WeatherPayload | undefined> {
  await writes.get(storage)
  const reading = (await entries(storage))[key]
  if (isWeatherReading(reading, unit) && isRecentWeather(reading)) return { ...reading, stale: true }
  const legacy = (await entries(storage, LEGACY_KEY))[key]
  return isWeatherReading(legacy, unit) && isRecentWeather(legacy) ? { ...legacy, stale: true } : undefined
}

export function saveWeatherCache(storage: ScopedStorage, key: string, reading: WeatherPayload): Promise<void> {
  if (reading.stale || !isRecentWeather(reading)) return Promise.resolve()
  const next = (writes.get(storage) ?? Promise.resolve()).then(async () => {
    const record = await entries(storage)
    const previous = record[key]
    if (isWeatherReading(previous, reading.unit) && isRecentWeather(previous) &&
      previous.updatedAt > reading.updatedAt) return
    record[key] = reading
    const kept = Object.entries(record)
      .filter(([, value]) => isWeatherReading(value, value?.unit) && isRecentWeather(value))
      .sort((left, right) => right[1].updatedAt - left[1].updatedAt)
      .slice(0, MAX_ENTRIES)
    await storage.setJson(KEY, Object.fromEntries(kept))
  }).catch(() => { /* The weather card still works when local storage is full or unavailable. */ })
  writes.set(storage, next)
  return next
}


/** Read older unit-specific records when no canonical Celsius sample has been kept yet. */
export async function readCelsiusWeatherCache(
  storage: ScopedStorage,
  key: string,
  legacyFahrenheitKey?: string,
): Promise<WeatherPayload | undefined> {
  const celsius = await readWeatherCache(storage, key, 'C')
  if (celsius || !legacyFahrenheitKey) return celsius
  const fahrenheit = await readWeatherCache(storage, legacyFahrenheitKey, 'F')
  if (!fahrenheit) return undefined
  const convert = <T extends number | null | undefined>(temperature: T) =>
    temperature == null ? temperature : (temperature - 32) * 5 / 9
  return {
    ...fahrenheit,
    unit: 'C',
    temperature: convert(fahrenheit.temperature),
    feelsLike: convert(fahrenheit.feelsLike),
    dewPoint: convert(fahrenheit.dewPoint),
    low: convert(fahrenheit.low),
    high: convert(fahrenheit.high),
    hourly: fahrenheit.hourly?.map((row) => ({ ...row, temperature: convert(row.temperature), feelsLike: convert(row.feelsLike) })),
    daily: fahrenheit.daily?.map((row) => ({ ...row, low: convert(row.low), high: convert(row.high) })),
  }
}
