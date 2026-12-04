import { scopePrefix } from '@/core/storage/namespace';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { withIndexedDbStore } from '@/core/storage/indexedDbStore';

const DB_NAME = 'studio-user-assets';
const STORE = 'wallpapers';
const REFERENCE_PREFIX = 'local-wallpaper:';

export function isLocalWallpaper(reference: string): boolean {
  return /^local-wallpaper:[a-f0-9-]{36}$/.test(reference);
}

export function isCloudWallpaper(reference: string): boolean {
  return /^cloud-wallpaper:[a-f0-9]{64}$/.test(reference);
}

function imageKey(scope: ScopedStorage, reference: string): string {
  if (!isLocalWallpaper(reference) && !isCloudWallpaper(reference))
    throw new Error('Invalid wallpaper reference');
  return scope.keyOf(reference);
}

export async function saveLocalWallpaper(scope: ScopedStorage, image: Blob): Promise<string> {
  const reference = REFERENCE_PREFIX + crypto.randomUUID();
  await withIndexedDbStore(DB_NAME, STORE, 'readwrite', (store) =>
    store.put(image, imageKey(scope, reference)),
  );
  return reference;
}

export async function readLocalWallpaper(
  scope: ScopedStorage,
  reference: string,
): Promise<Blob | null> {
  const value = await withIndexedDbStore<unknown>(DB_NAME, STORE, 'readonly', (store) =>
    store.get(imageKey(scope, reference)),
  );
  return value instanceof Blob && value.size > 0 && /^(image|video)\//.test(value.type) ? value : null;
}

export async function removeLocalWallpaper(scope: ScopedStorage, reference: string): Promise<void> {
  if (!isLocalWallpaper(reference)) return;
  await withIndexedDbStore(DB_NAME, STORE, 'readwrite', (store) =>
    store.delete(imageKey(scope, reference)),
  );
}

export async function cacheCloudWallpaper(
  scope: ScopedStorage,
  reference: string,
  image: Blob,
): Promise<void> {
  if (!isCloudWallpaper(reference)) throw new Error('Invalid cloud wallpaper reference');
  await withIndexedDbStore(DB_NAME, STORE, 'readwrite', (store) =>
    store.put(image, imageKey(scope, reference)),
  );
}

export async function removeCloudWallpaperCache(
  scope: ScopedStorage,
  reference: string,
): Promise<void> {
  if (!isCloudWallpaper(reference)) return;
  await withIndexedDbStore(DB_NAME, STORE, 'readwrite', (store) =>
    store.delete(imageKey(scope, reference)),
  );
}

export function clearWallpaperAssets(scope: ScopedStorage): Promise<undefined> {
  const prefix = scopePrefix(scope.scope);
  return withIndexedDbStore(DB_NAME, STORE, 'readwrite', store =>
    store.delete(IDBKeyRange.bound(prefix, prefix + '\uffff')),
  );
}
