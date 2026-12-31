import { defaultT } from '@/i18n';
import type { WallpaperDevice, WallpaperContent } from '@/domain/wallpaper';
import type {
  WallpaperCategory,
  WallpaperItem,
  WallpaperPageResult,
  WallpaperQuery,
  WallpaperRandomQuery,
  WallpaperRequest,
  WallpaperWorkerResponse,
} from './types';
import WallpapersWorker from './workers/wallpapers.worker.ts?worker';

let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<string, (response: WallpaperWorkerResponse) => void>();

function openWorker(): Worker {
  if (worker) return worker;
  const instance = new WallpapersWorker();
  instance.onmessage = ({ data }: MessageEvent<WallpaperWorkerResponse>) =>
    pending.get(data.id)?.(data);
  instance.onerror = () => {
    if (instance === worker) resetWallpaperRepository();
  };
  worker = instance;
  return instance;
}

function request<T>(query: WallpaperRequest, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const instance = openWorker();
    const id = String(++sequence);
    const cancel = () =>
      finish({ id, ok: false, error: defaultT('wallpaper.wallpaperQueryCanceled') });
    function finish(response: WallpaperWorkerResponse) {
      pending.delete(id);
      signal?.removeEventListener('abort', cancel);
      if (response.ok) resolve(response.data as T);
      else
        reject(
          new Error(
            response.error ??
              defaultT(
                response.errorKey ?? 'wallpaper.wallpaperCatalogQueryFailed',
                response.params,
              ),
          ),
        );
    }
    pending.set(id, finish);
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      instance.postMessage({ id, ...query });
    } catch (error) {
      finish({ id, ok: false, error: String(error) });
    }
  });
}

export function resetWallpaperRepository(): void {
  worker?.terminate();
  worker = undefined;
  for (const [id, finish] of pending)
    finish({ id, ok: false, error: defaultT('wallpaper.wallpaperCatalogClosed') });
}

export const wallpaperRepository = {
  categories: (device: WallpaperDevice, content: WallpaperContent, signal?: AbortSignal) =>
    request<WallpaperCategory[]>({ action: 'categories', payload: { device, content } }, signal),
  query: (query: WallpaperQuery, signal?: AbortSignal) =>
    request<WallpaperPageResult>({ action: 'query', payload: query }, signal),
  details: (ids: number[], signal?: AbortSignal) =>
    request<WallpaperItem[]>({ action: 'details', payload: ids }, signal),
  random: (query: WallpaperRandomQuery, signal?: AbortSignal) =>
    request<WallpaperItem[]>({ action: 'random', payload: query }, signal),
};
