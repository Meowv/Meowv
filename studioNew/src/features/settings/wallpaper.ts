import {
  loadWallpaperImage,
  WALLPAPER_IMAGE_TIMEOUT_MS,
} from '@/features/providers/wallpaperImage';
export { canDisplayWallpaper } from '@/features/providers/wallpaperImage';
export const MAX_LOCAL_WALLPAPER_BYTES = 20 * 1024 * 1024;

function encode(
  canvas: HTMLCanvasElement,
  quality: number,
  signal: AbortSignal,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    const finish = (result: Blob | null) => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      resolve(result);
    };
    const cancel = () => finish(null);
    const timeout = setTimeout(cancel, WALLPAPER_IMAGE_TIMEOUT_MS);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      canvas.toBlob(finish, 'image/webp', quality);
    } catch {
      finish(null);
    }
  });
}

/** Mirrors the image dimensions and compression target used by the reference implementation. */
export async function prepareLocalWallpaper(file: File, signal: AbortSignal): Promise<Blob | null> {
  const source = URL.createObjectURL(file);
  try {
    const image = await loadWallpaperImage(source, signal);
    signal.throwIfAborted();
    if (!image) return null;
    const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
    const type =
      ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' } as Record<string, string>)[
        extension
      ] ?? `image/${extension}`;
    const original = file.type.startsWith('image/') ? file : new Blob([file], { type });
    const scale = Math.min(1, 2560 / image.naturalWidth, 1440 / image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return original;
    try {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    } catch {
      return original;
    }
    const targetBytes = 2 * 1024 * 1024;
    let compressed: Blob | null = null;
    for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45, 0.35]) {
      signal.throwIfAborted();
      compressed = await encode(canvas, quality, signal);
      if (!compressed || compressed.size <= targetBytes) break;
    }
    signal.throwIfAborted();
    if (compressed && compressed.size > targetBytes) {
      const reduction = Math.sqrt(targetBytes / compressed.size) * 0.9;
      canvas.width = Math.max(1, Math.round(canvas.width * reduction));
      canvas.height = Math.max(1, Math.round(canvas.height * reduction));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      compressed = await encode(canvas, 0.7, signal);
    }
    signal.throwIfAborted();
    if (compressed) return compressed;
    // Some browsers can decode an image but cannot encode WebP. Keep the validated original.
    return original;
  } finally {
    URL.revokeObjectURL(source);
  }
}
