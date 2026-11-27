import type { AsyncStorage } from './storage'
import { buildStorageKey, parseStorageKey, scopePrefix, type StorageScope } from './namespace'

/**
 * A storage view bound to one `<origin, userId>` scope.
 *
 * Callers deal in logical keys (`layout`, `settings`); the physical key is derived, so it is
 * impossible to accidentally read another account's record by forgetting to prefix it.
 */
export class ScopedStorage {
  constructor(
    private readonly storage: AsyncStorage,
    readonly scope: StorageScope,
  ) {}

  /** Physical key for a logical key in this scope. Exposed for tests and diagnostics. */
  keyOf(logicalKey: string): string {
    return buildStorageKey(logicalKey, this.scope)
  }

  async get(logicalKey: string): Promise<string | null> {
    return this.storage.get(this.keyOf(logicalKey))
  }

  async set(logicalKey: string, value: string): Promise<void> {
    await this.storage.set(this.keyOf(logicalKey), value)
  }

  async remove(logicalKey: string): Promise<void> {
    await this.storage.remove(this.keyOf(logicalKey))
  }

  async keys(): Promise<string[]> {
    return this.storage.keys(scopePrefix(this.scope))
  }

  /**
   * Reads and parses a JSON record.
   *
   * Returns `null` when the record is absent **or corrupt**. Corruption is reported through the
   * optional `onCorrupt` callback instead of throwing, because a single bad record must not stop
   * the app from booting.
   */
  async getJson<T>(logicalKey: string, onCorrupt?: (raw: string, error: unknown) => void): Promise<T | null> {
    const raw = await this.get(logicalKey)
    if (raw === null) return null
    try {
      return JSON.parse(raw) as T
    } catch (error) {
      onCorrupt?.(raw, error)
      return null
    }
  }

  async setJson(logicalKey: string, value: unknown): Promise<void> {
    await this.set(logicalKey, JSON.stringify(value))
  }

  /** Removes every record in this scope. Used by "reset to defaults", never by logout. */
  async clear(): Promise<void> {
    const keys = await this.keys()
    await Promise.all(keys.map((key) => this.storage.remove(key)))
  }
}

/** Enumerates every scope present in storage when the server origin changes. */
export async function listScopes(storage: AsyncStorage): Promise<Array<StorageScope & { raw: string }>> {
  const keys = await storage.keys('studio:')
  const seen = new Map<string, StorageScope & { raw: string }>()

  for (const key of keys) {
    const parsed = parseStorageKey(key)
    if (!parsed) continue
    const id = `${parsed.originSegment}:${parsed.userSegment}`
    if (seen.has(id)) continue
    seen.set(id, {
      raw: id,
      serverOrigin: parsed.originSegment,
      userId: parsed.userSegment === 'anon' ? null : parsed.userSegment,
    })
  }

  return [...seen.values()]
}

/** Removes every record belonging to a given scope prefix. */
export async function clearScopeByPrefix(storage: AsyncStorage, prefix: string): Promise<number> {
  const keys = await storage.keys(prefix)
  await Promise.all(keys.map((key) => storage.remove(key)))
  return keys.length
}
