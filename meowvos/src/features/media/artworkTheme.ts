export interface ArtworkTheme {
  primary: string;
  secondary: string;
  canBlur: boolean;
}

// A readable grayscale image has no accent. An unreadable image can still tint the card visually.
type ArtworkThemeResult = ArtworkTheme | 'unreadable' | null;

const SAMPLE_SIZE = 32;
const CACHE_LIMIT = 48;
const FAILURE_TTL = 60_000;
const cache = new Map<string, { theme: ArtworkThemeResult; expires: number }>();
const pending = new Map<string, Promise<ArtworkThemeResult>>();

function isSamplableSource(src: string): boolean {
  try {
    const url = new URL(src, window.location.href);
    return (
      url.origin === window.location.origin || url.protocol === 'data:' || url.protocol === 'blob:'
    );
  } catch {
    return false;
  }
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (result: HTMLImageElement | null) => {
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      resolve(result);
    };
    const timeout = setTimeout(() => finish(null), 5000);
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = src;
  });
}

function pixelHue(red: number, green: number, blue: number, max: number, chroma: number) {
  const sector =
    max === red
      ? (green - blue) / chroma
      : max === green
        ? 2 + (blue - red) / chroma
        : 4 + (red - green) / chroma;
  return (sector * 60 + 360) % 360;
}

export function sampleArtworkColors(data: Uint8ClampedArray): [string, string] | null {
  const buckets = Array.from({ length: 24 }, () => ({ weight: 0, hue: 0, chroma: 0 }));
  for (let i = 0; i + 3 < data.length; i += 4) {
    const red = data[i]!;
    const green = data[i + 1]!;
    const blue = data[i + 2]!;
    const alpha = data[i + 3]! / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const chroma = max - min;
    if (alpha < 0.55 || chroma < 12 || max < 24 || min > 235) continue;

    // Neutral backgrounds contribute no hue, so even a small colored station mark can win.
    const weight = alpha * (chroma / 255) ** 1.5;
    const hue = pixelHue(red, green, blue, max, chroma);
    const bucket = buckets[Math.floor((hue + 7.5) / 15) % buckets.length]!;
    const centeredHue = hue >= 352.5 ? hue - 360 : hue;
    bucket.weight += weight;
    bucket.hue += centeredHue * weight;
    bucket.chroma += chroma * weight;
  }

  const [main, ...others] = buckets.sort((a, b) => b.weight - a.weight);
  if (!main?.weight) return null;
  const hue = main.hue / main.weight;
  const saturation = Math.min(56, 28 + (main.chroma / main.weight / 255) * 30);
  const secondary = others.find((bucket) => {
    if (bucket.weight < main.weight * 0.32) return false;
    const distance = Math.abs(bucket.hue / bucket.weight - hue);
    return Math.min(distance, 360 - distance) >= 30;
  });
  // Pull the secondary toward the main hue so contrasting artwork still produces a calm panel.
  const offset = secondary ? (((secondary.hue / secondary.weight - hue + 540) % 360) - 180) / 3 : 0;
  return [
    `hsl(${Math.round(hue)} ${Math.round(saturation)}% 52%)`,
    `hsl(${Math.round(hue + offset)} ${Math.round(saturation * 0.72)}% 43%)`,
  ];
}

async function readArtworkTheme(src: string, live: boolean): Promise<ArtworkThemeResult> {
  // 跨域封面大多未开放 CORS，强制以 CORS 模式加载只会产生控制台报错；直接走 tints 兜底。
  if (!isSamplableSource(src)) return 'unreadable';
  try {
    const image = await loadImage(src);
    if (!image) return 'unreadable';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SAMPLE_SIZE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return 'unreadable';
    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const colors = sampleArtworkColors(context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data);
    if (!colors) return null;
    return {
      primary: colors[0],
      secondary: colors[1],
      canBlur: !live && Math.min(image.naturalWidth, image.naturalHeight) >= 96,
    };
  } catch {
    return 'unreadable';
  }
}

export function artworkTheme(src: string, live: boolean): Promise<ArtworkThemeResult> {
  const key = `${live ? 'radio' : 'music'}:${src}`;
  const active = pending.get(key);
  if (active) return active;

  const cached = cache.get(key);
  cache.delete(key);
  if (cached && cached.expires > Date.now()) {
    cache.set(key, cached);
    return Promise.resolve(cached.theme);
  }

  const request = readArtworkTheme(src, live).then((theme) => {
    pending.delete(key);
    cache.set(key, {
      theme,
      expires: theme === 'unreadable' ? Date.now() + FAILURE_TTL : Infinity,
    });
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    return theme;
  });
  pending.set(key, request);
  return request;
}
