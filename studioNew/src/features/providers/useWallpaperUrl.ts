import { onBeforeUnmount, ref, watch } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { isLocalWallpaper, readLocalWallpaper } from './wallpaperStorage';
import { canDisplayWallpaper } from './wallpaperImage';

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
    if (!isLocalWallpaper(reference)) {
      replace(reference || fallback, false);
      return;
    }
    try {
      const image = target ? await readLocalWallpaper(target, reference) : null;
      if (request !== generation) return;
      if (!image) throw new Error('Local wallpaper is missing');
      const candidate = URL.createObjectURL(image);
      const usable = await canDisplayWallpaper(candidate, signal);
      if (request !== generation || !usable) {
        URL.revokeObjectURL(candidate);
        if (request !== generation) return;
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
