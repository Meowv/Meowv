import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { DEFAULT_WALLPAPER_COLOR, type WallpaperEffects } from '@/domain/wallpaper';
import type { PreparedWallpaper } from './media';
import {
  mixedMenuContrast,
  sampledWallpaperForeground,
  sampleWallpaperRegion,
  wallpaperColorPixel,
  type WallpaperForeground,
  type WallpaperInk,
} from './wallpaperAppearance';

const SAMPLE_COLUMNS = 128;
const SAMPLE_ROWS = 8;
const VIDEO_SAMPLE_INTERVAL = 1500;

export function useWallpaperContrast(
  surface: Ref<HTMLElement | undefined>,
  stripHeight: () => number,
  resource: () => PreparedWallpaper | undefined,
  effects: () => WallpaperEffects,
) {
  const foreground = ref<WallpaperForeground>();
  let context: CanvasRenderingContext2D | null | undefined;
  let lastVideoSample = -Infinity;
  let videoForeground: WallpaperInk | undefined;
  let pendingForeground: WallpaperInk | undefined;
  let unreadable: HTMLImageElement | HTMLVideoElement | undefined;

  function useFallback() {
    foreground.value = 'adaptive';
    videoForeground = undefined;
    pendingForeground = undefined;
  }

  function publish(candidate: WallpaperInk, confirmFrame: boolean): WallpaperInk {
    if (
      confirmFrame &&
      videoForeground &&
      videoForeground !== candidate &&
      pendingForeground !== candidate
    ) {
      pendingForeground = candidate;
      return videoForeground;
    }
    pendingForeground = undefined;
    foreground.value = candidate;
    return candidate;
  }

  function sample(confirmFrame = false): void {
    const height = stripHeight();
    const backdrop = surface.value;
    const wallpaper = resource();
    if (!height || !backdrop || document.hidden) return;
    const adjustments = effects();
    if (!wallpaper || wallpaper.kind === 'color') {
      const color = wallpaper?.color ?? DEFAULT_WALLPAPER_COLOR;
      publish(
        sampledWallpaperForeground([wallpaperColorPixel(color, adjustments.brightness / 100)]),
        false,
      );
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
    if (element === unreadable) return;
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
      if (mixedMenuContrast(pixels)) {
        foreground.value = 'adaptive';
        if (isVideo) lastVideoSample = performance.now();
        return;
      }
      const candidate = sampledWallpaperForeground(pixels, isVideo ? videoForeground : undefined);
      const applied = publish(candidate, isVideo && confirmFrame);
      if (isVideo) {
        videoForeground = applied;
        lastVideoSample = performance.now();
      }
    } catch (error) {
      useFallback();
      // A same-origin URL can redirect elsewhere. Discard a tainted canvas before reusing it.
      context = undefined;
      if (error instanceof DOMException && error.name === 'SecurityError') unreadable = element;
    }
  }

  function sampleVideoFrame() {
    const now = performance.now();
    if (!stripHeight() || document.hidden || now - lastVideoSample < VIDEO_SAMPLE_INTERVAL) return;
    lastVideoSample = now;
    sample(true);
  }

  function reset() {
    unreadable = undefined;
    videoForeground = undefined;
    pendingForeground = undefined;
    lastVideoSample = -Infinity;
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

  return { foreground, sample, sampleVideoFrame, useFallback };
}
