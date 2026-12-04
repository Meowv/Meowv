import { studioApi } from '@/core/api';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  wallpaperUrlIsAllowed,
  type WallpaperMediaType,
  type WallpaperSource,
} from '@/domain/wallpaper';
import { builtinWallpaperUrl } from '../builtin';
import { canDisplayWallpaper } from '../wallpaperImage';
import {
  isCloudWallpaper,
  readLocalWallpaper,
  cacheCloudWallpaper,
  removeCloudWallpaperCache,
} from '../wallpaperStorage';

export type PreparedWallpaper =
  | { kind: 'color'; color: string; release: () => void }
  | { kind: 'image' | 'video'; url: string; poster?: string; release: () => void };

export const WALLPAPER_FILE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm';
const imageLimit = 30 * 1024 * 1024;
const videoLimit = 100 * 1024 * 1024;
const localTypes: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

export function wallpaperFile(file: File): { blob: Blob; mediaType: WallpaperMediaType } {
  const type = Object.values(localTypes).includes(file.type)
    ? file.type
    : localTypes[file.name.split('.').at(-1)?.toLowerCase() ?? ''];
  if (!type || !file.size) throw new Error('format');
  const mediaType = type.startsWith('video/') ? 'video' : 'image';
  if (file.size > (mediaType === 'video' ? videoLimit : imageLimit)) throw new Error('size');
  return { blob: file.type === type ? file : new Blob([file], { type }), mediaType };
}

function loadVideo(url: string, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    let finished = false;
    const timeout = setTimeout(cancel, 15000);
    function finish(ready: boolean) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      video.onseeked = video.onloadeddata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(ready);
    }
    function cancel() {
      finish(false);
    }
    if (signal.aborted) return cancel();
    signal.addEventListener('abort', cancel, { once: true });
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => finish(video.videoWidth > 0 && video.videoHeight > 0);
    video.onerror = cancel;
    video.src = url;
  });
}

async function prepareCloudWallpaper(
  reference: string,
  scope: ScopedStorage,
  signal: AbortSignal,
): Promise<PreparedWallpaper> {
  async function decode(blob: Blob): Promise<PreparedWallpaper> {
    signal.throwIfAborted();
    if (!blob.type.startsWith('image/') || !blob.size || blob.size > 5 * 1024 * 1024)
      throw new Error('format');
    const url = URL.createObjectURL(blob);
    const release = () => URL.revokeObjectURL(url);
    try {
      const usable = await canDisplayWallpaper(url, signal);
      signal.throwIfAborted();
      if (!usable) throw new Error('media');
      return { kind: 'image', url, release };
    } catch (error) {
      release();
      throw error;
    }
  }

  const cached = await readLocalWallpaper(scope, reference).catch(() => null);
  if (cached) {
    try {
      return await decode(cached);
    } catch (error) {
      if (signal.aborted) throw error;
      await removeCloudWallpaperCache(scope, reference).catch(() => {});
    }
  }
  const image = await studioApi.user.background(reference.slice('cloud-wallpaper:'.length), signal);
  const prepared = await decode(image);
  await cacheCloudWallpaper(scope, reference, image).catch(() => {});
  if (signal.aborted) {
    prepared.release();
    signal.throwIfAborted();
  }
  return prepared;
}

export async function prepareWallpaper(
  source: WallpaperSource,
  scope: ScopedStorage | null,
  signal: AbortSignal,
): Promise<PreparedWallpaper> {
  signal.throwIfAborted();
  if (source.kind === 'color') {
    if (!/^#[a-f\d]{6}$/i.test(source.color)) throw new Error('format');
    return { kind: 'color', color: source.color, release() {} };
  }
  if (source.kind === 'legacy' && isCloudWallpaper(source.reference)) {
    if (!scope) throw new Error('storage');
    return prepareCloudWallpaper(source.reference, scope, signal);
  }
  let ownedUrl: string | undefined;
  const release = () => {
    if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    ownedUrl = undefined;
  };
  try {
    const kind = source.kind === 'legacy' ? 'image' : source.mediaType;
    let url: string | undefined;
    if (source.kind === 'local') {
      if (!scope) throw new Error('storage');
      const blob = await readLocalWallpaper(scope, source.reference).catch(() => null);
      signal.throwIfAborted();
      if (!blob || !blob.type.startsWith(kind + '/')) throw new Error('missing');
      url = ownedUrl = URL.createObjectURL(blob);
    } else if (source.kind === 'legacy') {
      url = builtinWallpaperUrl(source.reference);
    } else if (wallpaperUrlIsAllowed(source.url, source.kind === 'catalog')) {
      url = source.url;
    }
    if (!url) throw new Error('url');
    const poster =
      'posterUrl' in source && source.posterUrl && wallpaperUrlIsAllowed(source.posterUrl)
        ? source.posterUrl
        : undefined;
    const usable =
      kind === 'video' ? await loadVideo(url, signal) : await canDisplayWallpaper(url, signal);
    signal.throwIfAborted();
    if (!usable) throw new Error('media');
    return { kind, url, poster, release };
  } catch (error) {
    release();
    throw error;
  }
}
