export const WALLPAPER_IMAGE_TIMEOUT_MS = 8_000;

export function loadWallpaperImage(
  source: string,
  signal: AbortSignal,
): Promise<HTMLImageElement | null> {
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    const cancel = () => finish(false);
    const timeout = setTimeout(cancel, WALLPAPER_IMAGE_TIMEOUT_MS);

    function finish(usable: boolean): void {
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      signal.removeEventListener('abort', cancel);
      if (!usable) image.removeAttribute('src');
      resolve(usable ? image : null);
    }

    signal.addEventListener('abort', cancel, { once: true });
    image.onload = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0);
    image.onerror = cancel;
    image.src = source;
  });
}

export async function canDisplayWallpaper(source: string, signal: AbortSignal): Promise<boolean> {
  return (await loadWallpaperImage(source, signal)) !== null;
}
