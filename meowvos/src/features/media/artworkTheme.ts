interface ArtworkTheme {
  primary: string;
  secondary: string;
  canBlur: boolean;
}

const cache = new Map<string, Promise<ArtworkTheme | null>>();
const CACHE_LIMIT = 48;

function loadImage(src: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (result: HTMLImageElement | null) => {
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      resolve(result);
    };
    const timeout = setTimeout(() => finish(null), 5000);
    if (cors) image.crossOrigin = 'anonymous';
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = src;
  });
}

function sampleColors(image: HTMLImageElement): [string, string] | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, 32, 32);
    const { data } = context.getImageData(0, 0, 32, 32);
    const buckets = new Map<number, { weight: number; rgb: number[] }>();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!,
        g = data[i + 1]!,
        b = data[i + 2]!;
      if (data[i + 3]! < 180 || Math.max(r, g, b) < 24 || Math.min(r, g, b) > 235) continue;
      const key = (r >> 6) * 16 + (g >> 6) * 4 + (b >> 6);
      const weight = 0.2 + (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      const bucket = buckets.get(key) ?? { weight: 0, rgb: [0, 0, 0] };
      bucket.weight += weight;
      bucket.rgb[0]! += r * weight;
      bucket.rgb[1]! += g * weight;
      bucket.rgb[2]! += b * weight;
      buckets.set(key, bucket);
    }
    const sorted = [...buckets.values()].sort((a, b) => b.weight - a.weight);
    const first = sorted[0];
    if (!first) return null;
    const rgb = ({ rgb, weight }: typeof first) =>
      `rgb(${rgb.map((value) => Math.round(value / weight)).join(' ')})`;
    return [rgb(first), rgb(sorted[1] ?? first)];
  } catch {
    return null;
  }
}

export function artworkTheme(src: string, live: boolean): Promise<ArtworkTheme | null> {
  const key = `${live ? 'radio' : 'music'}:${src}`;
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }
  const request = (async () => {
    const image = await loadImage(src, true);
    // An image without CORS may still be rendered normally. Never read its pixels.
    const displayable = image ?? (!live ? await loadImage(src, false) : null);
    if (!displayable) return null;
    const colors = image && sampleColors(image);
    return {
      primary: colors?.[0] ?? (live ? '#287e78' : '#705caa'),
      secondary: colors?.[1] ?? (live ? '#365f87' : '#a14f82'),
      // Station marks stay sharp in the foreground. Their colors tint the surface.
      canBlur: !live && Math.min(displayable.naturalWidth, displayable.naturalHeight) >= 96,
    };
  })();
  cache.set(key, request);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  void request.then((result) => {
    if (!result && cache.get(key) === request) cache.delete(key);
  });
  return request;
}
