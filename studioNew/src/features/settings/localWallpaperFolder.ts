export interface WallpaperFile {
  name: string;
  getFile(): Promise<File>;
}

export interface WallpaperDirectory {
  name: string;
  values(): AsyncIterable<WallpaperFile & { kind: 'file' | 'directory' }>;
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
}

const DB_NAME = 'studio-wallpaper-folders';
const STORE = 'folders';

/** Folder handles stay on this browser, with a separate record for each server and account. */
async function withFolderStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let database: IDBDatabase | undefined;
    let transaction: IDBTransaction | undefined;
    let settled = false;
    const finish = (error?: unknown, value?: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      database?.close();
      if (error) reject(error);
      else resolve(value as T);
    };
    const timeout = setTimeout(() => {
      finish(new Error('Wallpaper folder storage timed out'));
      try {
        transaction?.abort();
      } catch {
        /* The transaction may already have completed. */
      }
    }, 1500);
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, 1);
    } catch (error) {
      finish(error);
      return;
    }
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () =>
      finish(request.error ?? new Error('Wallpaper folder storage unavailable'));
    request.onsuccess = () => {
      database = request.result;
      if (settled) {
        database.close();
        return;
      }
      try {
        transaction = database.transaction(STORE, mode);
        const result = operation(transaction.objectStore(STORE));
        transaction.oncomplete = () => finish(undefined, result.result);
        transaction.onabort = transaction.onerror = () =>
          finish(transaction?.error ?? new Error('Wallpaper folder storage failed'));
      } catch (error) {
        finish(error);
      }
    };
  });
}

export function saveWallpaperFolder(key: string, folder: WallpaperDirectory): Promise<IDBValidKey> {
  return withFolderStore('readwrite', (store) => store.put(folder, key));
}

export async function readWallpaperFolder(key: string): Promise<WallpaperDirectory | null> {
  const value = await withFolderStore<WallpaperDirectory | undefined>('readonly', (store) =>
    store.get(key),
  );
  return value && typeof value.values === 'function' && typeof value.queryPermission === 'function'
    ? value
    : null;
}

export async function listWallpaperFiles(
  folder: WallpaperDirectory,
  signal: AbortSignal,
): Promise<WallpaperFile[]> {
  signal.throwIfAborted();
  const entries: WallpaperFile[] = [];
  for await (const entry of folder.values()) {
    signal.throwIfAborted();
    if (entry.kind === 'file' && /\.(jpe?g|png|webp|gif|bmp|svg|avif)$/i.test(entry.name))
      entries.push(entry);
  }
  signal.throwIfAborted();
  return entries.sort((left, right) =>
    left.name.localeCompare(right.name, undefined, { numeric: true }),
  );
}
