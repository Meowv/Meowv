import { ref, watch, type Ref } from 'vue';
import { DEFAULT_WALLPAPER_COLOR, type WallpaperEffects } from '@/domain/wallpaper';
import type { PreparedWallpaper } from './media';

type WallpaperElement = HTMLImageElement | HTMLVideoElement;
type Bounds = { x: number; y: number; width: number; height: number };
const SAMPLE_COLUMNS = 24;
const SAMPLE_ROWS = 6;
const VIDEO_SAMPLE_INTERVAL = 1000;
const CONTRAST_MIDPOINT = Math.sqrt(0.05 * 1.05) - 0.05;

function linearChannel(value: number): number {
  const channel = Math.min(255, value) / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function luminance(r: number, g: number, b: number, brightness = 1): number {
  return (
    0.2126 * linearChannel(r * brightness) +
    0.7152 * linearChannel(g * brightness) +
    0.0722 * linearChannel(b * brightness)
  );
}

export function wallpaperUsesDarkInk(brightness: number, previousDarkInk?: boolean): boolean {
  // A small buffer on either side of the crossover keeps video cuts near it from flickering.
  const threshold =
    previousDarkInk === undefined
      ? CONTRAST_MIDPOINT
      : CONTRAST_MIDPOINT + (previousDarkInk ? -0.035 : 0.035);
  return brightness >= threshold;
}

function colorLuminance(hex: string, brightness: number): number {
  const color = Number.parseInt(hex.slice(1), 16);
  return luminance(color >> 16, (color >> 8) & 255, color & 255, brightness);
}

function drawMedia(
  context: CanvasRenderingContext2D,
  media: WallpaperElement,
  { x, y, width, height }: Bounds,
  fit: WallpaperEffects['fit'],
) {
  const sourceWidth = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
  const sourceHeight = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
  if (fit === 'fill') {
    context.drawImage(media, x, y, width, height);
    return;
  }
  const horizontal = width / sourceWidth;
  const vertical = height / sourceHeight;
  const scale =
    fit === 'center'
      ? 1
      : fit === 'contain'
        ? Math.min(horizontal, vertical)
        : Math.max(horizontal, vertical);
  const drawnWidth = sourceWidth * scale;
  const drawnHeight = sourceHeight * scale;
  context.drawImage(
    media,
    x + (width - drawnWidth) / 2,
    y + (height - drawnHeight) / 2,
    drawnWidth,
    drawnHeight,
  );
}

function sampleLuminance(
  context: CanvasRenderingContext2D,
  surface: DOMRect,
  bounds: Bounds,
  media: WallpaperElement,
  backgroundImage: boolean,
  height: number,
  effects: WallpaperEffects,
): number {
  context.canvas.width = SAMPLE_COLUMNS * 2;
  context.canvas.height = SAMPLE_ROWS;
  const edgeWidth = Math.min(200, surface.width / 2);
  const stripHeight = Math.min(surface.height, height + effects.blur);
  const scaleX = SAMPLE_COLUMNS / edgeWidth;
  const scaleY = SAMPLE_ROWS / stripHeight;
  for (const [index, left] of [0, surface.width - edgeWidth].entries()) {
    context.save();
    context.beginPath();
    context.rect(index * SAMPLE_COLUMNS, 0, SAMPLE_COLUMNS, SAMPLE_ROWS);
    context.clip();
    context.setTransform(scaleX, 0, 0, scaleY, index * SAMPLE_COLUMNS - left * scaleX, 0);
    context.fillStyle = DEFAULT_WALLPAPER_COLOR;
    context.fillRect(left, 0, edgeWidth, stripHeight);
    if (backgroundImage && effects.fit !== 'cover') {
      // WallpaperSurface uses the same image as a cover background behind letterboxed images.
      drawMedia(
        context,
        media,
        { x: 0, y: 0, width: surface.width, height: surface.height },
        'cover',
      );
    }
    context.filter = `brightness(${effects.brightness / 100})`;
    drawMedia(context, media, bounds, effects.fit);
    context.restore();
  }

  const { data } = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
  const values = [];
  for (let index = 0; index < data.length; index += 4) {
    values.push(luminance(data[index]!, data[index + 1]!, data[index + 2]!));
  }
  values.sort((a, b) => a - b);
  const center = values.length / 2;
  return (values[center - 1]! + values[center]!) / 2;
}

export function useWallpaperContrast(
  surface: Ref<HTMLElement | undefined>,
  stripHeight: () => number,
  resource: () => PreparedWallpaper | undefined,
  effects: () => WallpaperEffects,
) {
  const darkInk = ref(false);
  let context: CanvasRenderingContext2D | undefined;
  let lastVideoSample = -Infinity;
  let lastVideoTone: boolean | undefined;
  let imageProbe: HTMLImageElement | undefined;
  let unreadable: WallpaperElement | undefined;

  function sample(): void {
    const height = stripHeight();
    const backdrop = surface.value;
    const wallpaper = resource();
    if (!height || !backdrop) return;
    const adjustments = effects();
    if (!wallpaper || wallpaper.kind === 'color') {
      darkInk.value = wallpaperUsesDarkInk(
        colorLuminance(wallpaper?.color ?? DEFAULT_WALLPAPER_COLOR, adjustments.brightness / 100),
      );
      return;
    }

    const element = backdrop.querySelector<WallpaperElement>(
      '[data-active-wallpaper-layer] :is(img, video)',
    );
    const video = element instanceof HTMLVideoElement;
    if (!element || (video ? element.readyState < 2 : !element.naturalWidth)) return;
    const surfaceBounds = backdrop.getBoundingClientRect();
    const area = element.getBoundingClientRect();
    if (!surfaceBounds.width || !surfaceBounds.height || !area.width || !area.height) return;
    const copy = imageProbe?.naturalWidth ? imageProbe : undefined;
    const source = element === unreadable ? copy : element;
    if (!source) return;
    context ??=
      document.createElement('canvas').getContext('2d', { willReadFrequently: true }) ?? undefined;
    if (!context) return;

    try {
      const value = sampleLuminance(
        context,
        surfaceBounds,
        {
          x: area.x - surfaceBounds.x,
          y: area.y - surfaceBounds.y,
          width: area.width,
          height: area.height,
        },
        source,
        wallpaper.kind === 'image',
        height,
        adjustments,
      );
      darkInk.value = wallpaperUsesDarkInk(value, video ? lastVideoTone : undefined);
      if (video) lastVideoTone = darkInk.value;
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'SecurityError') return;
      unreadable = element;
      darkInk.value = false;
      // A separate CORS-enabled image keeps the displayed wallpaper working on hosts
      // that disallow pixel access. Avoid fetching a second copy of a remote video.
      const url = video ? wallpaper.poster : element.currentSrc;
      if (!url || imageProbe) return;
      const image = new Image();
      imageProbe = image;
      image.crossOrigin = 'anonymous';
      image.referrerPolicy = 'no-referrer';
      image.onload = () => {
        if (imageProbe === image && resource() === wallpaper) sample();
      };
      image.src = url;
    }
  }

  function sampleVideoFrame(): void {
    if (!stripHeight() || document.hidden) return;
    const now = performance.now();
    if (now - lastVideoSample < VIDEO_SAMPLE_INTERVAL) return;
    lastVideoSample = now;
    sample();
  }

  function reset(): void {
    if (imageProbe) imageProbe.onload = null;
    imageProbe = undefined;
    unreadable = undefined;
    lastVideoTone = undefined;
    lastVideoSample = -Infinity;
  }

  watch(resource, reset);
  watch(
    [stripHeight, resource, () => effects().brightness, () => effects().blur, () => effects().fit],
    sample,
    { flush: 'post' },
  );
  watch(
    [surface, stripHeight],
    ([element, height], _, onCleanup) => {
      if (!element || !height || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(sample);
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    },
    { flush: 'post' },
  );

  return { darkInk, sample, sampleVideoFrame, reset };
}
