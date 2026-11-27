/**
 * Storage adapters — pure Web.
 *
 * Local storage is synchronous while callers need an asynchronous contract, so every adapter is
 * promise-based. When localStorage is blocked (private mode, embedded webview), writes fall back
 * to an in-memory store: the app keeps working for the current tab and reports that data is not
 * persisted, instead of silently dropping writes.
 */

export type StorageKind = 'localStorage' | 'memory'

/** Asynchronous string key-value store. Callers own JSON encoding. */
export interface AsyncStorage {
  readonly kind: StorageKind
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
  /** All known keys, optionally filtered by prefix. */
  keys(prefix?: string): Promise<string[]>
}

/** Thrown when a specifically requested backend cannot be used in this runtime. */
export class StorageUnavailableError extends Error {
  constructor(readonly kind: StorageKind, reason: string) {
    super(`Storage backend '${kind}' is unavailable: ${reason}`)
    this.name = 'StorageUnavailableError'
  }
}

export class LocalStorageAdapter implements AsyncStorage {
  readonly kind = 'localStorage' as const

  constructor(private readonly store: Storage) {
    if (!store) throw new StorageUnavailableError('localStorage', 'no Storage instance supplied')
  }

  static isSupported(store?: Storage): boolean {
    const target = store ?? (typeof localStorage !== 'undefined' ? localStorage : null)
    if (!target) return false
    try {
      // Safari private mode exposes the API but throws on write.
      const probe = '__studio_probe__'
      target.setItem(probe, '1')
      target.removeItem(probe)
      return true
    } catch {
      return false
    }
  }

  async get(key: string): Promise<string | null> {
    return this.store.getItem(key)
  }

  async set(key: string, value: string): Promise<void> {
    this.store.setItem(key, value)
  }

  async remove(key: string): Promise<void> {
    this.store.removeItem(key)
  }

  async keys(prefix = ''): Promise<string[]> {
    const result: string[] = []
    for (let i = 0; i < this.store.length; i++) {
      const key = this.store.key(i)
      if (key !== null && key.startsWith(prefix)) result.push(key)
    }
    return result
  }
}

/** Last-resort backend: keeps the session usable but does not survive a reload. */
export class MemoryStorageAdapter implements AsyncStorage {
  readonly kind = 'memory' as const

  private readonly values = new Map<string, string>()

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null
  }

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value)
  }

  async remove(key: string): Promise<void> {
    this.values.delete(key)
  }

  async keys(prefix = ''): Promise<string[]> {
    return [...this.values.keys()].filter((key) => key.startsWith(prefix))
  }
}

/** Picks the backend for the current runtime. */
export function detectStorageKind(): StorageKind | null {
  if (LocalStorageAdapter.isSupported()) return 'localStorage'
  return 'memory'
}

/** Creates the best available adapter; never throws for a blocked localStorage. */
export function createStorage(deps: { localStorage?: Storage; preferMemory?: boolean } = {}): AsyncStorage {
  const store = deps.localStorage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
  if (!deps.preferMemory && store && LocalStorageAdapter.isSupported(store)) {
    return new LocalStorageAdapter(store)
  }
  return new MemoryStorageAdapter()
}
