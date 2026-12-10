import {
  wallpaperUrlIsAllowed,
  type WallpaperSource,
} from '@/domain/wallpaper';
import { canDisplayWallpaper } from '../wallpaperImage';

export type PreparedWallpaper =
  | { kind: 'color'; color: string; release: () => void }
  | { kind: 'image' | 'video'; url: string; poster?: string; release: () => void };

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

export async function prepareWallpaper(
  source: WallpaperSource,
  signal: AbortSignal,
): Promise<PreparedWallpaper> {
  signal.throwIfAborted();
  if (source.kind === 'color') {
    if (!/^#[a-f\d]{6}$/i.test(source.color)) throw new Error('format');
    return { kind: 'color', color: source.color, release() {} };
  }
  const release = () => {};
  const kind = source.mediaType;
  const url = wallpaperUrlIsAllowed(source.url, source.kind === 'catalog') ? source.url : undefined;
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
}
