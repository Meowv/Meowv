import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { faviconKey, invalidateFavicon, resolveFaviconUrl } from './faviconCache';
import { resolveIcon, type IconSource } from './icons';

/** Owns icon loading, online recovery and blob URL cleanup for one rendered item. */
export function useSiteIcon(item: () => IconSource, faviconBaseUrl: () => string) {
  const icon = computed(() => resolveIcon(item(), faviconBaseUrl()));
  const imageSrc = ref<string>();
  const retry = ref(0);
  let cacheKey: string | null = null;
  let ownedUrl: string | null = null;

  function setImage(src?: string, owned = false): void {
    if (ownedUrl && ownedUrl !== src) URL.revokeObjectURL(ownedUrl);
    ownedUrl = owned ? (src ?? null) : null;
    imageSrc.value = src;
  }

  watch(
    [() => icon.value.src, retry],
    async ([src], previous, onCleanup) => {
      let active = true;
      onCleanup(() => {
        active = false;
      });
      if (src !== previous?.[0]) setImage();
      cacheKey = null;
      if (!src) return;
      const base = faviconBaseUrl();
      const siteUrl = item().url;
      if (!base || !siteUrl || !src.startsWith(`${base}${base.includes('?') ? '&' : '?'}url=`)) {
        setImage(src);
        return;
      }
      const size = Number(new URL(src, window.location.href).searchParams.get('size') ?? 64);
      cacheKey = faviconKey(siteUrl, size);
      try {
        const resolved = await resolveFaviconUrl(src, cacheKey);
        if (!active) {
          URL.revokeObjectURL(resolved);
          return;
        }
        setImage(resolved, true);
      } catch {
        // The deterministic letter tile stays visible until a later refresh.
      }
    },
    { immediate: true },
  );

  function onImageError(): void {
    setImage();
    if (cacheKey) void invalidateFavicon(cacheKey);
  }

  function refresh(): void {
    retry.value += 1;
  }

  window.addEventListener('online', refresh);
  onBeforeUnmount(() => {
    window.removeEventListener('online', refresh);
    setImage();
  });

  return { icon, imageSrc, onImageError };
}
