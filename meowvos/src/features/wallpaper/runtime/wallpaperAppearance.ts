import { DEFAULT_WALLPAPER_COLOR, type WallpaperEffects } from '@/domain/wallpaper';

export type WallpaperInk = 'light' | 'dark';
export type WallpaperForeground = WallpaperInk | 'adaptive';
type Pixel = readonly [number, number, number];
type WallpaperElement = HTMLImageElement | HTMLVideoElement;
type Rect = Pick<DOMRectReadOnly, 'x' | 'y' | 'width' | 'height'>;
const CONTRAST_MIDPOINT = Math.sqrt(0.05 * 1.05) - 0.05;

function linearChannel(value: number): number {
  const channel = Math.min(255, value) / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: Pixel): number {
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}

function blend(pixel: Pixel, background: Pixel, alpha: number): Pixel {
  return [
    background[0] + (pixel[0] - background[0]) * alpha,
    background[1] + (pixel[1] - background[1]) * alpha,
    background[2] + (pixel[2] - background[2]) * alpha,
  ];
}

export function wallpaperForeground(level: number, previous?: WallpaperInk): WallpaperInk {
  const threshold = previous === 'dark' ? 0.15 : previous === 'light' ? 0.22 : CONTRAST_MIDPOINT;
  return level >= threshold ? 'dark' : 'light';
}

export function mixedMenuContrast(pixels: readonly Pixel[]) {
  let dark = 0,
    light = 0;
  for (const pixel of pixels) {
    const level = luminance(pixel);
    if (level < 0.15) dark++;
    if (level > 0.22) light++;
  }
  return pixels.length >= 8 && Math.min(dark, light) >= pixels.length * 0.12;
}

/** Uses the median to keep isolated reflections or shadows from changing the entire bar. */
export function sampledWallpaperForeground(
  pixels: readonly Pixel[],
  previous?: WallpaperInk,
): WallpaperInk {
  const sorted = pixels.map(luminance).sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  const median = (sorted[Math.floor(middle)]! + sorted[Math.ceil(middle)]!) / 2;
  return wallpaperForeground(median, previous);
}

export function wallpaperColorPixel(hex: string, brightness = 1): Pixel {
  const color = Number.parseInt(hex.slice(1), 16);
  return [
    (color >> 16) * brightness,
    ((color >> 8) & 255) * brightness,
    (color & 255) * brightness,
  ];
}

function drawMedia(
  context: CanvasRenderingContext2D,
  media: WallpaperElement,
  sourceWidth: number,
  sourceHeight: number,
  { x, y, width, height }: Rect,
  fit: WallpaperEffects['fit'],
  scaleX = 1,
  scaleY = 1,
) {
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  if (fit === 'fill') {
    context.drawImage(media, x, y, width, height);
  } else {
    const horizontal = width / scaleX / sourceWidth;
    const vertical = height / scaleY / sourceHeight;
    const scale =
      fit === 'center'
        ? 1
        : fit === 'contain'
          ? Math.min(horizontal, vertical)
          : Math.max(horizontal, vertical);
    const drawnWidth = sourceWidth * scale * scaleX;
    const drawnHeight = sourceHeight * scale * scaleY;
    context.drawImage(
      media,
      x + (width - drawnWidth) / 2,
      y + (height - drawnHeight) / 2,
      drawnWidth,
      drawnHeight,
    );
  }
  context.restore();
}

/** Samples a viewport-relative region using the media box's actual rendered position and scale. */
export function sampleWallpaperRegion(
  context: CanvasRenderingContext2D,
  element: WallpaperElement,
  surface: DOMRect,
  region: Rect,
  effects: WallpaperEffects,
): Pixel[] {
  const { width, height } = context.canvas;
  const box = element.getBoundingClientRect();
  const video = element instanceof HTMLVideoElement;
  const sourceWidth = video ? element.videoWidth : element.naturalWidth;
  const sourceHeight = video ? element.videoHeight : element.naturalHeight;
  const scaleX = box.width / (element.offsetWidth || box.width);
  const scaleY = box.height / (element.offsetHeight || box.height);
  const x = width / region.width;
  const y = height / region.height;

  function reset() {
    context.resetTransform();
    context.clearRect(0, 0, width, height);
    context.setTransform(x, 0, 0, y, -region.x * x, -region.y * y);
  }

  reset();
  drawMedia(
    context,
    element,
    sourceWidth,
    sourceHeight,
    {
      x: box.x - surface.x,
      y: box.y - surface.y,
      width: box.width,
      height: box.height,
    },
    effects.fit,
    scaleX,
    scaleY,
  );
  const foreground = context.getImageData(0, 0, width, height).data;

  let background: Uint8ClampedArray | undefined;
  if (!video && foreground.some((alpha, index) => index % 4 === 3 && alpha < 255)) {
    reset();
    drawMedia(
      context,
      element,
      sourceWidth,
      sourceHeight,
      {
        x: 0,
        y: 0,
        width: surface.width,
        height: surface.height,
      },
      'cover',
    );
    background = context.getImageData(0, 0, width, height).data;
  }

  const brightness = effects.brightness / 100;
  const fallback = wallpaperColorPixel(DEFAULT_WALLPAPER_COLOR);
  const pixels: Pixel[] = [];
  for (let index = 0; index < foreground.length; index += 4) {
    const alpha = foreground[index + 3]! / 255;
    const pixel: Pixel = [
      Math.min(255, foreground[index]! * brightness),
      Math.min(255, foreground[index + 1]! * brightness),
      Math.min(255, foreground[index + 2]! * brightness),
    ];
    const base = background
      ? blend(
          [background[index]!, background[index + 1]!, background[index + 2]!],
          fallback,
          background[index + 3]! / 255,
        )
      : fallback;
    pixels.push(blend(pixel, base, alpha));
  }
  return pixels;
}
