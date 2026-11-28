import type { ScopedStorage } from '@/core/storage/scopedStorage'
import type { WeatherPayload } from '@/core/api/types'

const KEY = 'weather-readings'
const MAX_ENTRIES = 16
const MAX_STALE_MS = 6 * 60 * 60 * 1000
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000
const writes = new WeakMap<ScopedStorage, Promise<void>>()

export function isWeatherReading(value: unknown, unit: 'C' | 'F'): value is WeatherPayload {
  if (!value || typeof value !== 'object') return false
  const reading = value as Partial<WeatherPayload>
  return (unit === 'C' || unit === 'F') && reading.unit === unit && Number.isFinite(reading.temperature) &&
    typeof reading.updatedAt === 'number' && Number.isFinite(reading.updatedAt) &&
    reading.updatedAt > 0 && reading.updatedAt <= 8.64e15 &&
    typeof reading.city === 'string' && typeof reading.condition === 'string' &&
    typeof reading.icon === 'string'
}

export function isRecentWeather(reading: WeatherPayload): boolean {
  const age = Date.now() - reading.updatedAt
  return age >= -CLOCK_TOLERANCE_MS && age < MAX_STALE_MS
}

async function entries(storage: ScopedStorage): Promise<Record<string, WeatherPayload>> {
  const record = await storage.getJson<Record<string, WeatherPayload>>(KEY).catch(() => null)
  return record && typeof record === 'object' && !Array.isArray(record) ? record : {}
}

export async function readWeatherCache(
  storage: ScopedStorage,
  key: string,
  unit: 'C' | 'F',
): Promise<WeatherPayload | undefined> {
  await writes.get(storage)
  const reading = (await entries(storage))[key]
  return isWeatherReading(reading, unit) && isRecentWeather(reading) ? { ...reading, stale: true } : undefined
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
