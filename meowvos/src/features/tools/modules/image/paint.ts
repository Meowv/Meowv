import { defaultT } from '@/i18n';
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
  scaleMode: 'percent' as 'percent' | 'fixed' | 'longest',
  lockAspect: true,
  longest: 2048,
  radius: 0,
  corners: [0, 0, 0, 0],
  splitRadius: false,
  radiusUnit: 'px' as 'px' | '%',
  padding: 0,
  margins: [0, 0, 0, 0],
  splitPadding: false,
  bg: '#ffffff',
  transparent: true,
  gradEnd: '',
  gradAngle: 90,
  bgOpacity: 1,
  logo: undefined as HTMLCanvasElement | undefined,
  position: 'center',
  mark: '',
  ink: '#ffffff',
  opacity: 0.75,
  angle: -25,
  fontSize: 0,
  logoScale: 0.42,
  tile: false,
  tileGap: 0,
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

export function cropRect(a: Asset) {
  const r = a.recipe;
  const cropW = a.w - r.left - r.right,
    cropH = a.h - r.top - r.bottom;
  let sw = cropW,
    sh = cropH;
  if (r.aspect > 0 && cropW > 0 && cropH > 0) {
    if (sw / sh > r.aspect) sw = Math.round(sh * r.aspect);
    else sh = Math.round(sw / r.aspect);
  }
  return {
    sx: r.left + Math.round((cropW - sw) / 2),
    sy: r.top + Math.round((cropH - sh) / 2),
    sw,
    sh,
  };
}

export function dimensions(a: Asset) {
  const r = a.recipe;
  const { sw, sh } = cropRect(a);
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
  ) {
    throw Error(defaultT('tools.image.checkCropDimensionsAndMargins'));
  }
  let w = 0,
    h = 0;
  if (r.scaleMode === 'fixed' && !r.lockAspect && r.width && r.height) {
    w = r.width;
    h = r.height;
  } else {
    let scale: number;
    if (r.scaleMode === 'fixed') {
      scale = Math.min(r.width ? r.width / sw : Infinity, r.height ? r.height / sh : Infinity);
      if (!Number.isFinite(scale)) scale = r.percent / 100 || 1;
    } else if (r.scaleMode === 'longest') {
      scale = r.longest > 0 ? r.longest / Math.max(sw, sh) : r.percent / 100 || 1;
    } else {
      scale = r.percent / 100;
      // 兼容未显式设置 scaleMode 的旧草稿
      if (!r.scaleMode) {
        scale = Math.min(
          r.percent / 100,
          r.width ? r.width / sw : Infinity,
          r.height ? r.height / sh : Infinity,
        );
      }
    }
    w = Math.round(sw * scale);
    h = Math.round(sh * scale);
  }
  if (w < 1 || h < 1) throw Error(defaultT('tools.image.dimensionsTooSmall'));
  const [top, right, bottom, left] = r.splitPadding
    ? r.margins
    : (Array(4).fill(r.padding) as number[]);
  const width = w + left + right,
    height = h + top + bottom;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    Math.max(width, height) > 100000
  ) {
    throw Error(defaultT('tools.image.reduceOutputDimensions'));
  }
  return { sw, sh, w, h, width, height, top, right, bottom, left };
}

function cornerRadii(r: Recipe, w: number, h: number) {
  const factor = r.radiusUnit === '%' ? Math.min(w, h) / 100 : 1;
  const values = (r.splitRadius ? r.corners : [r.radius, r.radius, r.radius, r.radius]).map((n) =>
    Math.round(n * factor),
  );
  // 圆角半径不超过所在边一半，避免过弯重叠
  const maxW = w / 2,
    maxH = h / 2;
  return values.map((v, i) => Math.max(0, Math.min(v, i % 2 === 0 ? maxH : maxW))) as [
    number,
    number,
    number,
    number,
  ];
}

function backgroundStyle(ctx: CanvasRenderingContext2D, r: Recipe, width: number, height: number) {
  if (!r.gradEnd) return r.bg;
  const angle = ((r.gradAngle || 0) * Math.PI) / 180;
  const cx = width / 2,
    cy = height / 2;
  const len = (Math.abs(width * Math.cos(angle)) + Math.abs(height * Math.sin(angle))) / 2;
  const grad = ctx.createLinearGradient(
    cx - (Math.cos(angle) * len) / 2,
    cy - (Math.sin(angle) * len) / 2,
    cx + (Math.cos(angle) * len) / 2,
    cy + (Math.sin(angle) * len) / 2,
  );
  grad.addColorStop(0, r.bg);
  grad.addColorStop(1, r.gradEnd);
  return grad;
}

function positionAnchor(position: string): [number, number] {
  switch (position) {
    case 'tl':
    case 'top-left':
      return [1 / 6, 1 / 6];
    case 'tc':
    case 'top':
      return [0.5, 1 / 6];
    case 'tr':
    case 'top-right':
      return [5 / 6, 1 / 6];
    case 'ml':
    case 'middle-left':
      return [1 / 6, 0.5];
    case 'mr':
    case 'middle-right':
      return [5 / 6, 0.5];
    case 'bl':
    case 'bottom-left':
      return [1 / 6, 5 / 6];
    case 'bc':
    case 'bottom':
    case 'bottom-center':
      return [0.5, 5 / 6];
    case 'br':
    case 'bottom-right':
      return [5 / 6, 5 / 6];
    default:
      return [0.5, 0.5];
  }
}

export async function paint(a: Asset, jpeg = false, limit = Infinity) {
  const r = a.recipe;
  const { sw, sh, w, h, width, height, top, left } = dimensions(a);
  const { sx, sy } = cropRect(a);
  const s = Math.min(1, limit / Math.max(width, height));
  const ctx = canvas(width * s, height * s);
  const bitmap = await createImageBitmap(a.file);
  try {
    ctx.scale(s, s);
    if (jpeg || !r.transparent || r.gradEnd) {
      ctx.save();
      ctx.globalAlpha = r.bgOpacity;
      ctx.fillStyle = backgroundStyle(ctx, r, width, height);
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, cornerRadii(r, w, h));
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, sx, sy, sw, sh, left, top, w, h);
    ctx.restore();
    if (r.mark || r.logo) {
      ctx.save();
      ctx.fillStyle = r.ink;
      ctx.globalAlpha = r.opacity;
      const font = r.fontSize > 0 ? r.fontSize : Math.max(12, Math.min(w, h) * 0.065);
      ctx.font = 'bold ' + font + 'px sans-serif';
      if (!r.tile) {
        const [ax, ay] = positionAnchor(r.position);
        ctx.translate(width * ax, height * ay);
        ctx.rotate((r.angle * Math.PI) / 180);
        stamp(ctx, r.logo, r.mark, w * 0.82, {
          logoScale: r.logoScale,
          maxLogoHeight: Math.max(24, w * r.logoScale * 0.7),
        });
      } else {
        const spanW = w * 0.55 + Math.max(0, r.tileGap);
        const spanH = font * 4.5 + Math.max(0, r.tileGap);
        const stepX = Math.max(font * 6, spanW);
        const stepY = Math.max(font * 3, spanH);
        ctx.rotate((r.angle * Math.PI) / 180);
        const n = Math.max(width, height) * 2;
        let guard = 0;
        for (let x = -n / 2; x <= n / 2 && guard < 500; x += stepX) {
          for (let y = -n / 2; y <= n / 2 && guard < 500; y += stepY) {
            ctx.save();
            ctx.translate(x, y);
            stamp(ctx, r.logo, r.mark, stepX * 0.72, {
              logoScale: r.logoScale,
              maxLogoHeight: stepY * 0.8,
            });
            ctx.restore();
            guard++;
          }
        }
      }
      ctx.restore();
    }
    return ctx.canvas;
  } finally {
    bitmap.close();
  }
}

/** 5-bit 桶内按真实均值还原色值，避免向下截断导致偏色，并统计占比。 */
export function paletteStats(c: HTMLCanvasElement): { color: string; percentage: number }[] {
  const side = 96;
  const ctx = canvas(side, side);
  ctx.drawImage(c, 0, 0, side, side);
  const pixels = ctx.getImageData(0, 0, side, side).data;
  const buckets = new Map<number, { weight: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3]!;
    if (a < 32) continue;
    const key = ((pixels[i]! >> 3) << 10) | ((pixels[i + 1]! >> 3) << 5) | (pixels[i + 2]! >> 3);
    const bucket = buckets.get(key) ?? { weight: 0, r: 0, g: 0, b: 0 };
    const alpha = a / 255;
    bucket.weight += alpha;
    bucket.r += pixels[i]! * alpha;
    bucket.g += pixels[i + 1]! * alpha;
    bucket.b += pixels[i + 2]! * alpha;
    buckets.set(key, bucket);
    total += a / 255;
  }
  if (!total) return [];
  return [...buckets.values()]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6)
    .map((b) => ({
      color: hex(
        Math.round(b.r / (b.weight || 1)),
        Math.round(b.g / (b.weight || 1)),
        Math.round(b.b / (b.weight || 1)),
      ),
      percentage: Math.round((b.weight / total) * 1000) / 10,
    }));
}

export function palette(c: HTMLCanvasElement) {
  return paletteStats(c).map((item) => item.color);
}

export interface MergeOptions {
  canvasW?: number;
  canvasH?: number;
  gap?: number;
  bg?: string;
  transparent?: boolean;
}

export function mergeMetrics(items: Asset[], layout: string, options: MergeOptions = {}) {
  const vertical = layout === 'vertical',
    free = layout === 'free';
  const gap = Math.max(0, Math.round(options.gap || 0));
  const sizes = items.map((item, i) => {
    const { width, height } = dimensions(item);
    const scale = free ? (item.zoom ?? 100) / 100 : 1;
    return {
      width: width * scale,
      height: height * scale,
      x: free ? (item.x ?? (i + 1) * 24) : 0,
      y: free ? (item.y ?? (i + 1) * 24) : 0,
    };
  });
  const sum = (key: 'width' | 'height') => sizes.reduce((n, d) => n + d[key], 0);
  const minX = sizes.length ? Math.min(0, ...sizes.map((d) => d.x)) : 0;
  const minY = sizes.length ? Math.min(0, ...sizes.map((d) => d.y)) : 0;
  const autoW = free
    ? Math.max(1, ...sizes.map((d) => d.width + d.x)) - minX
    : vertical
      ? Math.max(1, ...sizes.map((d) => d.width))
      : sum('width') + gap * Math.max(0, items.length - 1);
  const autoH = free
    ? Math.max(1, ...sizes.map((d) => d.height + d.y)) - minY
    : vertical
      ? sum('height') + gap * Math.max(0, items.length - 1)
      : Math.max(1, ...sizes.map((d) => d.height));
  const w = free && options.canvasW && options.canvasW > 0 ? options.canvasW : autoW,
    h = free && options.canvasH && options.canvasH > 0 ? options.canvasH : autoH;
  const originX = free && options.canvasW && options.canvasW > 0 ? 0 : minX,
    originY = free && options.canvasH && options.canvasH > 0 ? 0 : minY;
  return { w: Math.round(w), h: Math.round(h), sizes, originX, originY, vertical, free, gap };
}

export async function combine(
  items: Asset[],
  layout: string,
  jpeg: boolean,
  limit = Infinity,
  options: MergeOptions = {},
) {
  if (!items.length) throw Error(defaultT('tools.image.addImagesFirst'));
  const { w, h, sizes, originX, originY, vertical, free, gap } = mergeMetrics(
    items,
    layout,
    options,
  );
  const s = Math.min(1, limit / Math.max(w, h)),
    ctx = canvas(w * s, h * s);
  if (jpeg || options.transparent === false || options.bg) {
    ctx.fillStyle = options.bg || 'white';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  ctx.scale(s, s);
  let offset = 0;
  for (const [i, item] of items.entries()) {
    const { width, height, x, y } = sizes[i]!;
    const dx = free ? x - originX : vertical ? (w - width) / 2 : offset;
    const dy = free ? y - originY : vertical ? offset : (h - height) / 2;
    ctx.drawImage(await paint(item, jpeg, limit), dx, dy, width, height);
    offset += (vertical ? height : width) + gap;
  }
  return ctx.canvas;
}
