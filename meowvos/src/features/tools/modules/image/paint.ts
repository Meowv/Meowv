import { stamp } from '../../shared/watermark';
import { canvas } from '../../shared/files';
import { hex } from '../../shared/colors';
export const defaults = {
  aspect: 0,
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
  width: 0,
  height: 0,
  percent: 100,
  radius: 0,
  corners: [0, 0, 0, 0],
  splitRadius: false,
  padding: 0,
  margins: [0, 0, 0, 0],
  splitPadding: false,
  bg: '#ffffff',
  transparent: true,
  logo: undefined as HTMLCanvasElement | undefined,
  position: 'center',
  mark: '',
  ink: '#ffffff',
  opacity: 0.75,
  angle: -25,
  tile: false,
};
export type Recipe = typeof defaults;
export interface Asset {
  file: File;
  w: number;
  h: number;
  recipe: Recipe;
  x?: number;
  y?: number;
  zoom?: number;
}
export function dimensions(a: Asset) {
  const r = a.recipe;
  let sw = a.w - r.left - r.right,
    sh = a.h - r.top - r.bottom;
  if (r.aspect > 0) {
    if (sw / sh > r.aspect) sw = Math.round(sh * r.aspect);
    else sh = Math.round(sw / r.aspect);
  }
  if (
    Math.min(sw, sh) <= 0 ||
    [
      r.left,
      r.top,
      r.bottom,
      r.right,
      r.radius,
      r.padding,
      ...r.corners,
      ...r.margins,
      r.width,
      r.height,
    ].some((n) => !Number.isInteger(n) || n < 0)
  )
    throw Error('请检查裁剪、尺寸和边距');
  const scale = Math.min(
    r.percent / 100,
    r.width ? r.width / sw : Infinity,
    r.height ? r.height / sh : Infinity,
  );
  const w = Math.round(sw * scale),
    h = Math.round(sh * scale);
  if (w < 1 || h < 1) throw Error('尺寸过小');
  const [top, right, bottom, left] = r.splitPadding
    ? r.margins
    : (Array(4).fill(r.padding) as number[]);
  const width = w + left + right,
    height = h + top + bottom;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    Math.max(width, height) > 100000
  )
    throw Error('请缩小输出尺寸');
  return { sw, sh, w, h, width, height, top, left };
}
export async function paint(a: Asset, jpeg = false, limit = Infinity) {
  const r = a.recipe,
    { sw, sh, w, h, width, height, top, left } = dimensions(a);
  const s = Math.min(1, limit / Math.max(width, height));
  const ctx = canvas(width * s, height * s);
  const bitmap = await createImageBitmap(a.file);
  try {
    ctx.scale(s, s);
    if (jpeg || !r.transparent) {
      ctx.fillStyle = r.bg;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, r.splitRadius ? r.corners : r.radius);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, r.left, r.top, sw, sh, left, top, w, h);
    ctx.restore();
    if (r.mark || r.logo) {
      ctx.fillStyle = r.ink;
      ctx.globalAlpha = r.opacity;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const font = Math.max(10, Math.min(w, h) * 0.065);
      ctx.font = 'bold ' + font + 'px sans-serif';
      ctx.translate(
        width / 2,
        height * (r.tile ? 0.5 : r.position === 'top' ? 0.2 : r.position === 'bottom' ? 0.8 : 0.5),
      );
      ctx.rotate((r.angle * Math.PI) / 180);
      if (!r.tile) stamp(ctx, r.logo, r.mark, width * 0.88);
      else {
        const n = Math.max(w, h);
        for (let x = -n; x <= n; x += Math.max(n / 4, font * 7))
          for (let y = -n; y <= n; y += Math.max(n / 6, font * 3)) {
            ctx.save();
            ctx.translate(x, y);
            stamp(ctx, r.logo, r.mark, n / 5);
            ctx.restore();
          }
      }
    }
    return ctx.canvas;
  } finally {
    bitmap.close();
  }
}
export function palette(c: HTMLCanvasElement) {
  const ctx = canvas(64, 64);
  ctx.drawImage(c, 0, 0, 64, 64);
  const pixels = ctx.getImageData(0, 0, 64, 64).data;
  const counts = new Map<string, number>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 100) continue;
    const key = hex(pixels[i] & 240, pixels[i + 1] & 240, pixels[i + 2] & 240);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([c]) => c);
}
export async function combine(items: Asset[], layout: string, jpeg: boolean, limit = Infinity) {
  const vertical = layout === 'vertical',
    free = layout === 'free';
  const sizes = items.map((item) => {
    const { width, height } = dimensions(item);
    const scale = free ? (item.zoom ?? 100) / 100 : 1;
    return { width: width * scale, height: height * scale, x: item.x ?? 0, y: item.y ?? 0 };
  });
  const sum = (key: 'width' | 'height') => sizes.reduce((n, d) => n + d[key], 0);
  const w = free
    ? Math.max(...sizes.map((d) => d.width + d.x))
    : vertical
      ? Math.max(...sizes.map((d) => d.width))
      : sum('width');
  const h = free
    ? Math.max(...sizes.map((d) => d.height + d.y))
    : vertical
      ? sum('height')
      : Math.max(...sizes.map((d) => d.height));
  const s = Math.min(1, limit / Math.max(w, h)),
    ctx = canvas(w * s, h * s);
  if (jpeg) {
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, w, h);
  }
  let offset = 0;
  for (const [i, item] of items.entries()) {
    const { width, height, x, y } = sizes[i];
    ctx.drawImage(
      await paint(item, jpeg, limit),
      free ? x * s : vertical ? 0 : offset,
      free ? y * s : vertical ? offset : 0,
      width * s,
      height * s,
    );
    offset += (vertical ? height : width) * s;
  }
  return ctx.canvas;
}
