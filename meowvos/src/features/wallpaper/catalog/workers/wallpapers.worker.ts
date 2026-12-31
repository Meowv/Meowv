import type {
  WallpaperContent,
  WallpaperDevice,
  WallpaperItem,
  WallpaperRandomQuery,
  WallpaperWorkerRequest,
  WallpaperWorkerResponse,
} from '../types';
import { catalogMedia } from '../mediaSources';
import {
  filterCategories,
  prepareCatalog as prepareCatalogIndex,
  publicItem,
  queryPreparedCatalogs,
  type CatalogItem,
  type PreparedCatalog,
  type WallpaperCatalog,
} from './catalog-query';

interface CatalogEntry {
  file: string;
  fileSize?: number;
}

interface CatalogManifest {
  schemaVersion?: number;
  catalogs?: Record<string, CatalogEntry>;
  bootstrap?: string;
  encryption?: string;
  encryptionVersion?: number;
  compression?: string;
  generatedAt?: string;
}

interface PersistedCatalog {
  key: string;
  version: string;
  bucket: string;
  payload: ArrayBuffer;
}

const CATALOG_CACHE_DB = 'meowv-os-wallpaper-catalog';
const CATALOG_CACHE_STORE = 'catalogs';

let manifest: CatalogManifest | null = null;
let manifestPromise: Promise<CatalogManifest> | null = null;
const CATALOG_BUCKETS = [
  'desktop:dynamic',
  'desktop:static',
  'mobile:dynamic',
  'mobile:static',
] as const;
type CatalogBucket = (typeof CATALOG_BUCKETS)[number];

const catalogs = new Map<CatalogBucket, PreparedCatalog>();
const catalogPromises = new Map<CatalogBucket, Promise<PreparedCatalog>>();
const itemsById = new Map<number, CatalogItem>();
let cacheCleanupPromise: Promise<void> | null = null;
let cacheDbPromise: Promise<IDBDatabase> | undefined;

const CATALOG_ENCRYPTION_VERSION = 2;
const CATALOG_ENCRYPTION_NAME = 'aes-256-gcm';
const CATALOG_COMPRESSION = 'gzip';
const CATALOG_MAGIC = new Uint8Array([0x4d, 0x57, 0x50, 0x43]);
const WALLPAPER_RELEASE_KEY = import.meta.env.VITE_WALLPAPER_KEY as string | undefined;
const catalogKeyPromises = new Map<string, Promise<CryptoKey>>();

function dataBaseUrl(): string {
  return `${import.meta.env.BASE_URL}data/`;
}

async function loadManifest(): Promise<CatalogManifest> {
  if (manifest) return manifest;
  if (manifestPromise) return manifestPromise;
  manifestPromise = (async () => {
    let value: CatalogManifest;
    try {
      const response = await fetch(`${dataBaseUrl()}wallpapers.catalog.json`, {
        cache: 'no-cache',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok)
        throw new CatalogError('wallpaper.couldntLoadWallpaperManifestHttp', {
          status: response.status,
        });
      value = (await response.json()) as CatalogManifest;
    } catch (error) {
      const saved = await readCachedCatalog('manifest');
      if (!saved) throw error;
      value = JSON.parse(new TextDecoder().decode(saved.payload)) as CatalogManifest;
    }
    if (value.schemaVersion !== 2 || !value.catalogs) {
      throw new CatalogError('wallpaper.unsupportedWallpaperManifestFormat');
    }
    for (const bucket of CATALOG_BUCKETS) {
      if (!/^wallpapers\.catalog\.[a-z0-9.-]+\.bin$/.test(value.catalogs[bucket]?.file ?? '')) {
        throw new CatalogError('wallpaper.wallpaperManifestMissingBucket', { bucket });
      }
    }
    if (
      value.encryption !== CATALOG_ENCRYPTION_NAME ||
      value.encryptionVersion !== CATALOG_ENCRYPTION_VERSION ||
      value.compression !== CATALOG_COMPRESSION
    ) {
      throw new CatalogError('wallpaper.unsupportedWallpaperCatalogEncryptionFormat');
    }
    manifest = value;
    void writeCachedCatalog({
      key: 'manifest',
      version: value.generatedAt ?? 'unknown',
      bucket: 'manifest',
      payload: new TextEncoder().encode(JSON.stringify(value)).buffer,
    });
    return value;
  })();
  try {
    return await manifestPromise;
  } finally {
    manifestPromise = null;
  }
}

function bucketKey(device: WallpaperDevice, content: WallpaperContent): CatalogBucket {
  return `${device}:${content}` as CatalogBucket;
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function encryptionKey(context: string): Promise<CryptoKey> {
  const pending = catalogKeyPromises.get(context);
  if (pending) return pending;
  const promise = (async () => {
    if (!WALLPAPER_RELEASE_KEY)
      throw new CatalogError('wallpaper.wallpaperCatalogDecryptionKeyUnavailable');
    const masterKey = decodeBase64(WALLPAPER_RELEASE_KEY);
    if (masterKey.length !== 32)
      throw new CatalogError('wallpaper.invalidWallpaperCatalogDecryptionKey');
    const contextBytes = new TextEncoder().encode(context);
    const material = new Uint8Array(
      masterKey.length + CATALOG_MAGIC.length + 1 + contextBytes.length,
    );
    material.set(masterKey, 0);
    material.set(CATALOG_MAGIC, masterKey.length);
    material[masterKey.length + CATALOG_MAGIC.length] = CATALOG_ENCRYPTION_VERSION;
    material.set(contextBytes, masterKey.length + CATALOG_MAGIC.length + 1);
    const digest = await crypto.subtle.digest('SHA-256', material);
    return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['decrypt']);
  })();
  catalogKeyPromises.set(context, promise);
  try {
    return await promise;
  } finally {
    catalogKeyPromises.delete(context);
  }
}

async function decryptPayload(payload: ArrayBuffer, context: string): Promise<string> {
  const bytes = new Uint8Array(payload);
  const headerSize = CATALOG_MAGIC.length + 1 + 12 + 16;
  if (bytes.length <= headerSize)
    throw new CatalogError('wallpaper.invalidEncryptedWallpaperCatalogFile');
  for (let index = 0; index < CATALOG_MAGIC.length; index += 1) {
    if (bytes[index] !== CATALOG_MAGIC[index])
      throw new CatalogError('wallpaper.invalidEncryptedWallpaperCatalogFile');
  }
  if (bytes[CATALOG_MAGIC.length] !== CATALOG_ENCRYPTION_VERSION) {
    throw new CatalogError('wallpaper.wallpaperEncryptionVersionMismatch');
  }
  const ivStart = CATALOG_MAGIC.length + 1;
  const tagStart = ivStart + 12;
  const ciphertextStart = tagStart + 16;
  const iv = bytes.slice(ivStart, tagStart);
  const encrypted = new Uint8Array(bytes.length - ciphertextStart + 16);
  encrypted.set(bytes.slice(ciphertextStart), 0);
  encrypted.set(bytes.slice(tagStart, ciphertextStart), bytes.length - ciphertextStart);
  try {
    const clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, tagLength: 128 },
      await encryptionKey(context),
      encrypted,
    );
    const stream = new Blob([clear]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  } catch {
    throw new CatalogError('wallpaper.wallpaperCatalogDecryptionFailed');
  }
}

function openCache(): Promise<IDBDatabase> {
  if (cacheDbPromise) return cacheDbPromise;
  cacheDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(CATALOG_CACHE_DB, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CATALOG_CACHE_STORE)) {
        db.createObjectStore(CATALOG_CACHE_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        cacheDbPromise = undefined;
      };
      resolve(db);
    };
    request.onerror = () => {
      cacheDbPromise = undefined;
      reject(request.error ?? new CatalogError('wallpaper.cantOpenLocalWallpaperCache'));
    };
    request.onblocked = () => {
      cacheDbPromise = undefined;
      reject(new CatalogError('wallpaper.cantOpenLocalWallpaperCache'));
    };
  });
  return cacheDbPromise;
}

async function readCachedCatalog(key: string): Promise<PersistedCatalog | null> {
  try {
    const db = await openCache();
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction(CATALOG_CACHE_STORE, 'readonly')
        .objectStore(CATALOG_CACHE_STORE)
        .get(key);
      request.onsuccess = () => resolve((request.result as PersistedCatalog | undefined) ?? null);
      request.onerror = () =>
        reject(request.error ?? new CatalogError('wallpaper.cantReadLocalWallpaperCache'));
    });
  } catch {
    return null;
  }
}

async function writeCachedCatalog(record: PersistedCatalog): Promise<void> {
  try {
    const db = await openCache();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(CATALOG_CACHE_STORE, 'readwrite');
      const store = transaction.objectStore(CATALOG_CACHE_STORE);
      store.put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new CatalogError('wallpaper.cantSaveLocalWallpaperCache'));
    });
  } catch {
    // 本地缓存不可用时继续使用内存目录。
  }
}

async function cleanupCachedCatalogs(version: string): Promise<void> {
  if (cacheCleanupPromise) return cacheCleanupPromise;
  cacheCleanupPromise = (async () => {
    try {
      const db = await openCache();
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(CATALOG_CACHE_STORE, 'readwrite');
        transaction.objectStore(CATALOG_CACHE_STORE).openCursor().onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
          if (!cursor) return;
          const value = cursor.value as PersistedCatalog;
          if (value.version !== version) cursor.delete();
          cursor.continue();
        };
        transaction.oncomplete = () => resolve();
        transaction.onerror = () =>
          reject(transaction.error ?? new CatalogError('wallpaper.cantClearLocalWallpaperCache'));
      });
    } catch {
      // 本地缓存不可用时继续使用内存目录。
    }
  })();
  return cacheCleanupPromise;
}

function prepareCatalog(value: WallpaperCatalog, bucket: CatalogBucket): PreparedCatalog {
  if (value.schemaVersion !== 2 || bucketKey(value.deviceType, value.contentType) !== bucket) {
    throw new CatalogError('wallpaper.wallpaperCatalogFragmentMismatch');
  }
  for (const item of value.items) itemsById.set(item.id, item);
  const prepared = prepareCatalogIndex(value);
  catalogs.set(bucket, prepared);
  return prepared;
}

async function loadCatalog(bucket: CatalogBucket): Promise<PreparedCatalog> {
  const existing = catalogs.get(bucket);
  if (existing) return existing;
  const pending = catalogPromises.get(bucket);
  if (pending) return pending;
  const promise = (async () => {
    const currentManifest = await loadManifest();
    const version = currentManifest.generatedAt ?? 'unknown';
    const file = currentManifest.catalogs![bucket].file;
    const key = `${version}:${currentManifest.encryptionVersion}:${file}`;
    function decode(payload: ArrayBuffer) {
      return decryptPayload(payload, bucket).then((clear) =>
        prepareCatalog(JSON.parse(clear) as WallpaperCatalog, bucket),
      );
    }
    const cached = await readCachedCatalog(key);
    if (cached) {
      try {
        return await decode(cached.payload);
      } catch {
        /* Fetch a fresh shard if the cache became invalid. */
      }
    }
    const response = await fetch(`${dataBaseUrl()}${file}`, {
      cache: 'force-cache',
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new CatalogError('wallpaper.couldntLoadWallpaperCatalogHttp', {
        status: response.status,
      });
    const payload = await response.arrayBuffer();
    const prepared = await decode(payload);
    await cleanupCachedCatalogs(version);
    void writeCachedCatalog({ key, version, bucket, payload });
    return prepared;
  })();
  catalogPromises.set(bucket, promise);
  try {
    return await promise;
  } finally {
    catalogPromises.delete(bucket);
  }
}

async function details(ids: number[]): Promise<WallpaperItem[]> {
  if (ids.some((id) => !itemsById.has(id)))
    await Promise.allSettled(CATALOG_BUCKETS.map(loadCatalog));
  return ids.flatMap((id) => {
    const item = itemsById.get(id);
    return item ? [publicItem(item)] : [];
  });
}

let bagKey = '';
let bag: CatalogItem[] = [];
let signature: number[] = [];

async function randomWallpapers(query: WallpaperRandomQuery): Promise<WallpaperItem[]> {
  if (query.favoriteIds?.length === 0 || query.categoryIds?.length === 0) return [];
  const buckets = query.devices.flatMap((device) =>
    query.contents.map((content) => bucketKey(device, content)),
  );
  const values = await Promise.all(buckets.map(loadCatalog));
  const favorites = query.favoriteIds && new Set(query.favoriteIds);
  const playable = values.flatMap((catalog) => {
    const categoryIds =
      query.categoryIds &&
      new Set(query.categoryIds.flatMap((id) => [...(catalog.allowedCategoryIds.get(id) ?? [])]));
    return catalog.items
      .map(({ item }) => item)
      .filter(
        (item) =>
          catalogMedia(item).apply &&
          (!favorites || favorites.has(item.id)) &&
          (!categoryIds || item.categoryIds.some((id) => categoryIds.has(id))),
      );
  });
  const excluded = new Set(query.excludeIds);
  const allowed = playable.filter((item) => !excluded.has(item.id));
  if (!allowed.length)
    return playable.length === 1 && excluded.has(playable[0]!.id) ? [publicItem(playable[0]!)] : [];
  const recent = new Set(query.recentIds);
  const key = JSON.stringify([buckets, query.categoryIds, query.favoriteIds, query.avoidRepeat]);
  if (
    bagKey !== key ||
    signature.length !== playable.length ||
    signature.some((id, index) => id !== playable[index]?.id)
  ) {
    bagKey = key;
    signature = playable.map((item) => item.id);
    bag = [];
  }
  if (!query.avoidRepeat || !bag.some((item) => !excluded.has(item.id))) {
    bag = [...playable];
    for (let end = bag.length - 1; end > 0; end--) {
      const index = Math.floor(Math.random() * (end + 1));
      [bag[index], bag[end]] = [bag[end]!, bag[index]!];
    }
  }
  const available = bag.filter((item) => !excluded.has(item.id)).reverse();
  const selection = available.find((item) => !recent.has(item.id)) ?? available[0];
  if (!selection) return [];
  if (query.avoidRepeat) bag = bag.filter((item) => item.id !== selection.id);
  return [publicItem(selection)];
}

// Worker 只传递错误键，由主线程按当前语言显示。
class CatalogError extends Error {
  constructor(
    key: string,
    readonly params?: Record<string, number | string>,
  ) {
    super(key);
  }
}

self.onmessage = async (event: MessageEvent<WallpaperWorkerRequest>) => {
  const request = event.data;
  const response: WallpaperWorkerResponse = { id: request.id, ok: true };
  try {
    switch (request.action) {
      case 'categories':
        response.data = filterCategories(
          (await loadCatalog(bucketKey(request.payload.device, request.payload.content))).catalog
            .categories,
          request.payload.device,
          request.payload.content,
        );
        break;
      case 'query':
        response.data = queryPreparedCatalogs(
          await loadCatalog(bucketKey(request.payload.device, request.payload.content)),
          request.payload,
        );
        break;
      case 'details':
        response.data = await details(request.payload);
        break;
      case 'random':
        response.data = await randomWallpapers(request.payload);
        break;
    }
  } catch (error) {
    response.ok = false;
    if (error instanceof CatalogError) {
      response.errorKey = error.message;
      response.params = error.params;
    } else if (error instanceof Error) response.error = error.message;
  }
  self.postMessage(response);
};
