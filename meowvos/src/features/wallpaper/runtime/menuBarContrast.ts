import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { DEFAULT_WALLPAPER_COLOR, type WallpaperEffects } from '@/domain/wallpaper';
import type { PreparedWallpaper } from './media';
import {
  menuStripForeground,
  sampledWallpaperForeground,
  sampleWallpaperRegion,
  wallpaperColorPixel,
  type WallpaperForeground,
} from './wallpaperAppearance';

const SAMPLE_COLUMNS = 128;
const SAMPLE_ROWS = 8;

export function useWallpaperContrast(
  surface: Ref<HTMLElement | undefined>,
  stripHeight: () => number,
  resource: () => PreparedWallpaper | undefined,
  effects: () => WallpaperEffects,
) {
  const foreground = ref<WallpaperForeground>();
  let context: CanvasRenderingContext2D | null | undefined;
  let sampledVideo: HTMLVideoElement | undefined;
  let unreadable: HTMLImageElement | HTMLVideoElement | undefined;

  function useFallback() {
    // A live backdrop filter would change ink on every frame of an unreadable video.
    const current = resource();
    foreground.value = current?.kind === 'video' && !current.poster ? 'light' : 'adaptive';
  }

  function sample(): void {
    const height = stripHeight();
    const backdrop = surface.value;
    const wallpaper = resource();
    if (!height || !backdrop || document.hidden) return;
    const adjustments = effects();
    if (!wallpaper || wallpaper.kind === 'color') {
      const color = wallpaper?.color ?? DEFAULT_WALLPAPER_COLOR;
      foreground.value = sampledWallpaperForeground([
        wallpaperColorPixel(color, adjustments.brightness / 100),
      ]);
      return;
    }

    const element = backdrop.querySelector<HTMLImageElement | HTMLVideoElement>(
      '[data-active-wallpaper-layer] :is(img, video)',
    );
    const isVideo = element instanceof HTMLVideoElement;
    if (
      !element ||
      (isVideo ? element.readyState < 2 || !element.videoWidth : !element.naturalWidth)
    )
      return;
    if (element === unreadable || element === sampledVideo) return;
    // Playback can use a cross-origin CDN directly. Pixel sampling never causes a second request.
    if (new URL(element.currentSrc || element.src, location.href).origin !== location.origin) {
      unreadable = element;
      useFallback();
      return;
    }
    const bounds = backdrop.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    if (!bounds.width || !bounds.height || !box.width || !box.height) return;

    if (context === undefined) {
      const canvas = document.createElement('canvas');
      canvas.width = SAMPLE_COLUMNS;
      canvas.height = SAMPLE_ROWS;
      context = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!context) {
      useFallback();
      return;
    }

    try {
      const pixels = sampleWallpaperRegion(
        context,
        element,
        bounds,
        {
          x: 0,
          y: 0,
          width: bounds.width,
          // The CSS blur also pulls surrounding pixels into the visible strip.
          height: Math.min(bounds.height, height + adjustments.blur),
        },
        adjustments,
      );
      foreground.value = menuStripForeground(pixels, bounds.width, SAMPLE_COLUMNS);
      if (isVideo) sampledVideo = element;
    } catch (error) {
      useFallback();
      // A same-origin URL can redirect elsewhere. Discard a tainted canvas before reusing it.
      context = undefined;
      if (error instanceof DOMException && error.name === 'SecurityError') unreadable = element;
    }
  }

  function reset() {
    unreadable = undefined;
    sampledVideo = undefined;
  }

  const refresh = () => sample();
  watch(resource, reset, { flush: 'sync' });
  watch(
    [stripHeight, resource, () => effects().brightness, () => effects().blur, () => effects().fit],
    refresh,
    { flush: 'post' },
  );
  watch(
    [surface, stripHeight],
    ([element, height], _, onCleanup) => {
      if (!element || !height || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(refresh);
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    },
    { flush: 'post' },
  );
  onMounted(() => {
    refresh();
    window.addEventListener('resize', refresh);
    document.addEventListener('visibilitychange', refresh);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('resize', refresh);
    document.removeEventListener('visibilitychange', refresh);
  });

  return { foreground, sample, useFallback };
}
