import { defaultT } from '@/i18n';
import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import { stamp } from '../../shared/watermark';
import { canvas, encode } from '../../shared/files';

export interface Page {
  id: number;
  source: number;
  index: number;
  angle: number;
  mark?: string;
  logo?: HTMLCanvasElement;
  markSize?: number;
  markColor?: string;
  markOpacity?: number;
  wmAngle?: number;
  wmPos?: string;
  logoScale?: number;
  numbered?: boolean;
  position?: string;
  pattern?: string;
  numSize?: number;
}

export interface PdfMetaInput {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
}

/** 不静默改写用户输入：仅在不含序号占位符时追加 {n}。 */
export function formatPattern(pattern?: string): string {
  const raw = (pattern ?? '').trim() || '{n}';
  if (/\{(?:n|02|03)\}/.test(raw)) return raw;
  return (raw.endsWith(' ') ? raw : raw + ' ') + '{n}';
}

export function formatPageNumber(pattern: string | undefined, num: number, total: number): string {
  return formatPattern(pattern)
    .replaceAll('{total}', String(total))
    .replaceAll('{03}', String(num).padStart(3, '0'))
    .replaceAll('{02}', String(num).padStart(2, '0'))
    .replaceAll('{n}', String(num));
}

export function range(text: string, pages: Page[]) {
  const ids = new Set<number>();
  const trimmed = text.trim();
  if (!trimmed) throw Error(defaultT('tools.pdf.rangeRequired'));
  for (const item of trimmed.split(/[,，]/)) {
    const token = item.trim().toLowerCase();
    if (['odd', '奇', '奇数页'].includes(token)) {
      pages.forEach((p, i) => {
        if (i % 2 === 0) ids.add(p.id);
      });
      continue;
    }
    if (['even', '偶', '偶数页'].includes(token)) {
      pages.forEach((p, i) => {
        if (i % 2 === 1) ids.add(p.id);
      });
      continue;
    }
    const m = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw Error(defaultT('tools.pdf.invalidRange'));
    const a = Number(m[1]),
      b = Number(m[2] ?? m[1]);
    if (a < 1 || b < a || b > pages.length) throw Error(defaultT('tools.pdf.pageNumberOutOfRange'));
    for (let i = a; i <= b; i++) ids.add(pages[i - 1]!.id);
  }
  return [...ids];
}

/** 分组拆分（; 分隔各份）与范围拆分（每段一份）。 */
export function parsePageGroups(text: string, pageCount: number, bySemicolon: boolean): number[][] {
  const sep = bySemicolon ? /[;；]/ : /[,，]/;
  const parts = text
    .split(sep)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) throw Error(defaultT('tools.pdf.enterPageRangesToSplit'));
  return parts.map((part) => {
    const nums = new Set<number>();
    for (const tokenRaw of part.split(/[,，]/)) {
      const token = tokenRaw.trim();
      const m = token.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!m) throw Error(defaultT('tools.pdf.isnTAValidPageNumber', { token }));
      const a = Number(m[1]),
        b = Number(m[2] ?? m[1]);
      if (a < 1 || b < a || b > pageCount)
        throw Error(defaultT('tools.pdf.pageNumbersMustBeBetween1', { pageCount }));
      for (let n = a; n <= b; n++) nums.add(n);
    }
    return [...nums];
  });
}

export function parityPositions(pageCount: number, parity: 'odd' | 'even') {
  return Array.from({ length: pageCount }, (_, i) => i + 1).filter((n) =>
    parity === 'odd' ? n % 2 === 1 : n % 2 === 0,
  );
}

function hexRgb(color: string, fallback = '#3c465f') {
  const value = /^#[\da-f]{6}$/i.test(color) ? color : fallback;
  const n = parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const WM_POS = new Set(['tl', 'tc', 'tr', 'ml', 'center', 'mr', 'bl', 'bc', 'br']);

function gridCenter(pos: string | undefined, w: number, h: number): [number, number] {
  const p = pos && WM_POS.has(pos) ? pos : 'center';
  const map: Record<string, [number, number]> = {
    tl: [0, 0],
    tc: [1, 0],
    tr: [2, 0],
    ml: [0, 1],
    center: [1, 1],
    mr: [2, 1],
    bl: [0, 2],
    bc: [1, 2],
    br: [2, 2],
  };
  const [c, r] = map[p] ?? map.center!;
  return [w * (c === 0 ? 0.2 : c === 1 ? 0.5 : 0.8), h * (r === 0 ? 0.18 : r === 1 ? 0.5 : 0.82)];
}

function pageNumBox(
  pos: string | undefined,
  w: number,
  h: number,
  margin: number,
): [number, number, CanvasTextAlign] {
  switch (pos) {
    case 'tl':
    case 'top-left':
      return [margin, margin, 'left'];
    case 'tc':
    case 'top':
      return [w / 2, margin, 'center'];
    case 'tr':
    case 'top-right':
      return [w - margin, margin, 'right'];
    case 'bl':
    case 'bottom-left':
      return [margin, h - margin, 'left'];
    case 'br':
    case 'bottom-right':
      return [w - margin, h - margin, 'right'];
    default:
      return [w / 2, h - margin, 'center'];
  }
}

/** 缩略图/大图预览叠加层（与 buildPdf 使用同一套参数）。 */
export function annotate(
  ctx: CanvasRenderingContext2D,
  p: Page,
  num: number,
  ptScale = 1,
  total = 1,
) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (p.mark || p.logo) {
    const sizePt =
      p.markSize && p.markSize > 0
        ? p.markSize
        : Math.min(54, Math.round((Math.min(w, h) / ptScale) * 0.075));
    ctx.save();
    const [cx, cy] = gridCenter(p.wmPos, w, h);
    ctx.translate(cx, cy);
    ctx.rotate(((p.wmAngle ?? -30) * Math.PI) / 180);
    ctx.globalAlpha = p.markOpacity ?? 0.34;
    ctx.fillStyle = p.markColor || '#3c465f';
    ctx.font = 'bold ' + sizePt * ptScale + 'px sans-serif';
    stamp(ctx, p.logo, p.mark ?? '', w * 0.82, {
      logoScale: p.logoScale ? Math.min(0.8, Math.max(0.2, p.logoScale / 100)) : 0.42,
      maxLogoHeight: h * 0.22 * ((p.logoScale ?? 100) / 100) * 2,
    });
    ctx.restore();
  }
  if (p.numbered) {
    ctx.fillStyle = '#222222';
    const fontSize = (p.numSize && p.numSize > 0 ? p.numSize : 12) * ptScale;
    ctx.font = fontSize + 'px sans-serif';
    const [x, y, align] = pageNumBox(p.position, w, h, Math.max(18 * ptScale, h * 0.035));
    ctx.textAlign = align;
    ctx.fillText(formatPageNumber(p.pattern, num, total), x, y);
  }
  ctx.restore();
}

function canWinAnsi(font: PDFFont, text: string) {
  try {
    font.encodeText(text);
    return true;
  } catch {
    return false;
  }
}

async function textStripPng(
  text: string,
  fontSize: number,
  color: string,
  bold: boolean,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const supersample = 2.5;
  const measureCtx = canvas(8, 8);
  measureCtx.font = `${bold ? 'bold ' : ''}${fontSize}px sans-serif`;
  const measured = Math.ceil(measureCtx.measureText(text).width);
  const cssW = Math.max(8, measured + fontSize),
    cssH = Math.ceil(fontSize * 1.6);
  const ctx = canvas(cssW * supersample, cssH * supersample);
  ctx.scale(supersample, supersample);
  ctx.font = `${bold ? 'bold ' : ''}${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, cssW / 2, cssH / 2);
  const blob = await encode(ctx.canvas, 'image/png');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: cssW, height: cssH };
}

/** 在临时 PDF 页上绘制居中旋转的图片（局部坐标系左上角为原点）。 */
function drawCenteredImage(
  page: PDFPage,
  img: PDFImage,
  cx: number,
  cyFromTop: number,
  w: number,
  h: number,
  wmAngle: number,
  bh: number,
  opacity: number,
) {
  const theta = (-wmAngle * Math.PI) / 180;
  const dx = -w / 2,
    dy = -h / 2;
  const cos = Math.cos(theta),
    sin = Math.sin(theta);
  const anchorX = cx + (dx * cos - dy * sin);
  const anchorY = bh - cyFromTop + (dx * sin + dy * cos);
  page.drawImage(img, {
    x: anchorX,
    y: anchorY,
    width: w,
    height: h,
    rotate: degrees(-wmAngle),
    opacity,
  });
}

function drawRotatedText(
  page: PDFPage,
  font: PDFFont,
  text: string,
  size: number,
  cx: number,
  cyFromTop: number,
  wmAngle: number,
  bh: number,
  opacity: number,
  color: ReturnType<typeof rgb>,
) {
  const tw = font.widthOfTextAtSize(text, size);
  const theta = (-wmAngle * Math.PI) / 180;
  const dx = -tw / 2,
    dy = -size * 0.34;
  const cos = Math.cos(theta),
    sin = Math.sin(theta);
  page.drawText(text, {
    x: cx + (dx * cos - dy * sin),
    y: bh - cyFromTop + (dx * sin + dy * cos),
    size,
    font,
    color,
    opacity,
    rotate: degrees(-wmAngle),
  });
}

async function drawOverlayVector(
  tmp: PDFDocument,
  tp: PDFPage,
  font: PDFFont,
  p: Page,
  num: number,
  total: number,
  logoBytes: WeakMap<HTMLCanvasElement, Promise<Uint8Array>>,
) {
  const { width: bw, height: bh } = tp.getSize();
  if (p.mark || p.logo) {
    const sizePt =
      p.markSize && p.markSize > 0
        ? p.markSize
        : Math.min(54, Math.round(Math.min(bw, bh) * 0.075));
    const opacity = p.markOpacity ?? 0.34;
    const wmAngle = p.wmAngle ?? -30;
    const [cx, cy] = gridCenter(p.wmPos, bw, bh);
    const logoScale = p.logoScale ? p.logoScale / 100 : 0.5;
    let logoH = 0;
    if (p.logo) {
      let pending = logoBytes.get(p.logo);
      if (!pending) {
        pending = (async () =>
          new Uint8Array(await (await encode(p.logo!, 'image/png')).arrayBuffer()))();
        logoBytes.set(p.logo, pending);
      }
      const png = await pending;
      const img = await tmp.embedPng(png);
      const maxW = bw * Math.min(0.6, Math.max(0.2, logoScale)) * 0.85,
        maxH = bh * 0.24 * Math.min(2, Math.max(0.3, logoScale * 1.6));
      const scale = Math.min(maxW / img.width, maxH / img.height);
      const lw = img.width * scale,
        lh = img.height * scale;
      logoH = lh;
      drawCenteredImage(
        tp,
        img,
        cx,
        p.mark ? cy - lh / 2 - sizePt * 0.4 : cy,
        lw,
        lh,
        wmAngle,
        bh,
        opacity,
      );
    }
    if (p.mark) {
      const textY = p.logo ? cy + logoH / 2 + sizePt * 0.85 : cy;
      const color = p.markColor || '#3c465f';
      if (canWinAnsi(font, p.mark)) {
        drawRotatedText(tp, font, p.mark, sizePt, cx, textY, wmAngle, bh, opacity, hexRgb(color));
      } else {
        const strip = await textStripPng(p.mark, sizePt, color, true);
        const embedded = await tmp.embedPng(strip.bytes);
        drawCenteredImage(tp, embedded, cx, textY, strip.width, strip.height, wmAngle, bh, opacity);
      }
    }
  }
  if (p.numbered) {
    const text = formatPageNumber(p.pattern, num, total);
    const sizePt = p.numSize && p.numSize > 0 ? p.numSize : 12;
    const [ax, ayFromTop] = pageNumBox(p.position, bw, bh, 24);
    const margin = 24;
    if (canWinAnsi(font, text)) {
      const wText = font.widthOfTextAtSize(text, sizePt);
      const trueCx = ax === margin ? ax + wText / 2 : ax === bw - margin ? ax - wText / 2 : ax;
      drawRotatedText(tp, font, text, sizePt, trueCx, ayFromTop, 0, bh, 1, rgb(0.13, 0.13, 0.13));
    } else {
      const strip = await textStripPng(text, sizePt, '#222222', false);
      const embedded = await tmp.embedPng(strip.bytes);
      const stripCx =
        ax === margin ? ax + strip.width / 2 : ax === bw - margin ? ax - strip.width / 2 : ax;
      drawCenteredImage(tp, embedded, stripCx, ayFromTop, strip.width, strip.height, 0, bh, 1);
    }
  }
}

export async function buildPdf(
  pages: Page[],
  sources: (PDFDocument | undefined)[],
  number: (p: Page) => number,
  signal?: AbortSignal,
  options?: {
    meta?: PdfMetaInput;
    renderLocked?: (p: Page) => Promise<HTMLCanvasElement>;
  },
) {
  const out = await PDFDocument.create();
  const tmp = await PDFDocument.create();
  const font = await tmp.embedFont(StandardFonts.Helvetica);
  const logoCache = new WeakMap<HTMLCanvasElement, Promise<Uint8Array>>();
  const numberedList = pages.filter((p) => p.numbered);

  for (const p of pages) {
    signal?.throwIfAborted();
    const sourceDoc = sources[p.source];
    if (sourceDoc) {
      const [page] = await out.copyPages(sourceDoc, [p.index]);
      const angle = (((page.getRotation().angle + p.angle) % 360) + 360) % 360;
      page.setRotation(degrees(angle));
      out.addPage(page);
      if (p.logo || p.mark || p.numbered) {
        const { width: w, height: h, x, y } = page.getCropBox();
        const bw = angle % 180 ? h : w,
          bh = angle % 180 ? w : h;
        const tp = tmp.addPage([bw, bh]);
        const total = Math.max(numberedList.length, 1);
        const pageNumber = p.numbered ? number(p) : 1;
        await drawOverlayVector(tmp, tp, font, p, pageNumber, total, logoCache);
        const embedded = await out.embedPage(tp);
        page.drawPage(embedded, {
          width: bw,
          height: bh,
          x: x + ([90, 180].includes(angle) ? w : 0),
          y: y + (angle >= 180 ? h : 0),
          rotate: degrees(angle),
        });
      }
    } else if (options?.renderLocked) {
      // 用户密码加密的 PDF 无法由 pdf-lib 直接读取对象树，解锁后按页面渲染为高分辨率副本
      const c = await options.renderLocked(p);
      const png = await out.embedPng(await (await encode(c, 'image/png')).arrayBuffer());
      const page = out.addPage([c.width, c.height]);
      page.drawImage(png, { x: 0, y: 0, width: c.width, height: c.height });
    }
  }
  applyMetadata(out, options?.meta);
  const bytes = await out.save();
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

function applyMetadata(out: PDFDocument, meta?: PdfMetaInput) {
  if (!meta) return;
  if (meta.title !== undefined)
    meta.title.trim() ? out.setTitle(meta.title.trim()) : out.setTitle('');
  if (meta.author !== undefined)
    meta.author.trim() ? out.setAuthor(meta.author.trim()) : out.setAuthor('');
  if (meta.subject !== undefined)
    meta.subject.trim() ? out.setSubject(meta.subject.trim()) : out.setSubject('');
  if (meta.creator !== undefined)
    meta.creator.trim() ? out.setCreator(meta.creator.trim()) : out.setCreator('');
  if (meta.keywords !== undefined) {
    const keywords = meta.keywords
      .split(/[,，;；]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (keywords.length) out.setKeywords(keywords);
    else out.setKeywords([]);
  }
}
