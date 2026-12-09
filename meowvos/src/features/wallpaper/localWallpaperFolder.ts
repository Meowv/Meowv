import { withIndexedDbStore } from '@/core/storage/indexedDbStore';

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

const DB_NAME = 'meowv-os-wallpaper-folders';
const STORE = 'folders';

export function saveWallpaperFolder(key: string, folder: WallpaperDirectory): Promise<IDBValidKey> {
  return withIndexedDbStore(DB_NAME, STORE, 'readwrite', (store) => store.put(folder, key));
}

export async function readWallpaperFolder(key: string): Promise<WallpaperDirectory | null> {
  const value = await withIndexedDbStore<WallpaperDirectory | undefined>(
    DB_NAME,
    STORE,
    'readonly',
    (store) => store.get(key),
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

export function clearWallpaperFolder(key: string): Promise<undefined> {
  return withIndexedDbStore(DB_NAME, STORE, 'readwrite', store => store.delete(key));
}
