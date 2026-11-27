/**
 * IndexedDB cache for proxied favicons.
 *
 * The backend already sends `Cache-Control: public, max-age=86400`; this layer is the second,
 * offline-capable copy the original kept in `studio-assets`. A failed cache or fetch never
 * changes what the user sees: the caller falls back to the proxy URL (and then to a letter tile).
 */

const DB_NAME = 'studio-assets'
const STORE = 'favicons'
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

interface CachedEntry {
  key: string
  blob: Blob
  storedAt: number
}

let databasePromise: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'))
  })
  return databasePromise
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

/** Returns a cached blob URL, or fetches and caches the proxy response. */
export async function resolveFaviconUrl(proxyUrl: string, key: string): Promise<string> {
  const db = await openDatabase()
  const store = db.transaction(STORE, 'readonly').objectStore(STORE)
  const cached = await requestResult<CachedEntry | undefined>(store.get(key) as IDBRequest<CachedEntry | undefined>)

  if (cached?.blob && Date.now() - cached.storedAt < MAX_AGE_MS) {
    return URL.createObjectURL(cached.blob)
  }

  const response = await fetch(proxyUrl)
  if (!response.ok) throw new Error(`favicon ${response.status}`)
  const blob = await response.blob()
  if (!blob.type.startsWith('image/')) throw new Error('favicon is not an image')

  const write = db.transaction(STORE, 'readwrite').objectStore(STORE)
  write.put({ key, blob, storedAt: Date.now() } satisfies CachedEntry)
  return URL.createObjectURL(blob)
}

/** Cache key derived from the target site, not from the proxy URL's query order. */
export function faviconKey(url: string, size = 64): string {
  return `${size}:${url.toLowerCase()}`
}
