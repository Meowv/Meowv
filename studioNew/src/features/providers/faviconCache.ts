const DB_NAME = 'studio-assets';
const STORE = 'favicons';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ICON_BYTES = 512 * 1024;

interface CachedEntry {
  key: string;
  blob: Blob;
  storedAt: number;
}

let databasePromise: Promise<IDBDatabase> | null = null;
const pending = new Map<string, Promise<Blob>>();

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      reject(new Error('Favicon cache open timed out'));
    }, 1500);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      request.result.onversionchange = () => {
        request.result.close();
        databasePromise = null;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timeout);
      settled = true;
      reject(request.error ?? new Error('Favicon cache open failed'));
    };
  });
  databasePromise = opening.catch((error: unknown) => {
    databasePromise = null;
    throw error;
  });
  return databasePromise;
}

function readEntry(db: IDBDatabase, key: string): Promise<CachedEntry | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readonly');
    const request = transaction.objectStore(STORE).get(key) as IDBRequest<CachedEntry | undefined>;
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Favicon cache read failed'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Favicon cache read aborted'));
  });
}

function writeEntry(db: IDBDatabase, entry: CachedEntry): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Favicon cache write failed'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Favicon cache write aborted'));
    transaction.objectStore(STORE).put(entry);
  });
}

function validBlob(blob: Blob | undefined): blob is Blob {
  return Boolean(
    blob &&
    blob.size > 0 &&
    blob.size <= MAX_ICON_BYTES &&
    typeof blob.type === 'string' &&
    blob.type.startsWith('image/'),
  );
}

async function fetchIcon(proxyUrl: string): Promise<Blob> {
  const response = await fetch(proxyUrl, {
    signal: AbortSignal.timeout(15_000),
    cache: 'no-cache',
  });
  if (!response.ok) throw new Error(`favicon ${response.status}`);
  const blob = await response.blob();
  if (!validBlob(blob)) throw new Error('Invalid favicon image');
  return blob;
}

/** Returns an owned blob URL. Concurrent callers share the download. */
export async function resolveFaviconUrl(proxyUrl: string, key: string): Promise<string> {
  const db = await openDatabase().catch(() => null);
  const cached = db ? await readEntry(db, key).catch(() => undefined) : undefined;
  const cachedBlob = validBlob(cached?.blob) ? cached.blob : undefined;
  const age = cached ? Date.now() - cached.storedAt : Number.POSITIVE_INFINITY;
  if (cachedBlob && age >= 0 && age < MAX_AGE_MS) return URL.createObjectURL(cachedBlob);

  let download = pending.get(proxyUrl);
  if (!download) {
    download = fetchIcon(proxyUrl);
    pending.set(proxyUrl, download);
  }
  try {
    const blob = await download;
    if (db) await writeEntry(db, { key, blob, storedAt: Date.now() }).catch(() => {});
    return URL.createObjectURL(blob);
  } catch (error) {
    if (cachedBlob) return URL.createObjectURL(cachedBlob);
    throw error;
  } finally {
    if (pending.get(proxyUrl) === download) pending.delete(proxyUrl);
  }
}

/** Removes a cached image rejected by the browser decoder. */
export async function invalidateFavicon(key: string): Promise<void> {
  try {
    const db = await openDatabase();
    db.transaction(STORE, 'readwrite').objectStore(STORE).delete(key);
  } catch {
    // A later online refresh can still fetch a new image.
  }
}

export function faviconKey(url: string, size = 64): string {
  return `${size}:${url.toLowerCase()}`;
}
