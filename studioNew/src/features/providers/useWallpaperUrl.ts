import { onBeforeUnmount, ref, watch } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  isLocalWallpaper,
  isCloudWallpaper,
  readLocalWallpaper,
  cacheCloudWallpaper,
  removeCloudWallpaperCache,
} from './wallpaperStorage';
import { canDisplayWallpaper } from './wallpaperImage';
import { studioApi } from '@/core/api';

/** Resolves local image references without exposing another account's files or retaining blob URLs. */
export function useWallpaperUrl(
  source: () => string,
  scope: () => ScopedStorage | null,
  fallback: string,
) {
  const url = ref(fallback);
  const unavailable = ref(false);
  let generation = 0;
  let ownedUrl: string | null = null;
  let previousScope: ScopedStorage | null = null;
  let controller = new AbortController();

  function replace(next: string, owned: boolean): void {
    const previous = ownedUrl;
    url.value = next;
    ownedUrl = owned ? next : null;
    if (previous) URL.revokeObjectURL(previous);
  }

  async function refresh(): Promise<void> {
    const request = ++generation;
    controller.abort();
    controller = new AbortController();
    const signal = controller.signal;
    const reference = source();
    const target = scope();
    unavailable.value = false;
    if (target !== previousScope) replace(fallback, false);
    previousScope = target;
    const cloud = isCloudWallpaper(reference);
    if (!isLocalWallpaper(reference) && !cloud) {
      replace(reference || fallback, false);
      return;
    }
    try {
      let image = target ? await readLocalWallpaper(target, reference).catch(() => null) : null;
      if (!image && cloud && target) {
        image = await studioApi.user.background(reference.slice('cloud-wallpaper:'.length), signal);
        if (request !== generation) return;
        if (!image.type.startsWith('image/') || image.size === 0 || image.size > 5 * 1024 * 1024)
          throw new Error('Invalid cloud image');
        await cacheCloudWallpaper(target, reference, image).catch(() => {});
      }
      if (request !== generation) return;
      if (!image) throw new Error('Local wallpaper is missing');
      const candidate = URL.createObjectURL(image);
      const usable = await canDisplayWallpaper(candidate, signal);
      if (request !== generation || !usable) {
        URL.revokeObjectURL(candidate);
        if (request !== generation) return;
        if (cloud && target) await removeCloudWallpaperCache(target, reference).catch(() => {});
        throw new Error('Local wallpaper could not be decoded');
      }
      replace(candidate, true);
    } catch {
      if (request !== generation) return;
      replace(fallback, false);
      unavailable.value = true;
    }
  }

  watch([source, scope], () => void refresh(), { immediate: true });
  onBeforeUnmount(() => {
    generation++;
    controller.abort();
    if (ownedUrl) URL.revokeObjectURL(ownedUrl);
  });
  return { url, unavailable, refresh };
}
