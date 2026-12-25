import { stamp } from '../../shared/watermark';
import { PDFDocument, degrees } from 'pdf-lib';
import { canvas, encode } from '../../shared/files';
export interface Page {
  id: number;
  source: number;
  index: number;
  angle: number;
  mark?: string;
  logo?: HTMLCanvasElement;
  numbered?: boolean;
  position?: string;
  pattern?: string;
}
export function range(text: string, pages: Page[]) {
  const ids = new Set<number>();
  for (const item of text.split(/[,，]/)) {
    const m = item.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw Error('请输入页码范围，如 1,3-5');
    const a = Number(m[1]),
      b = Number(m[2] ?? m[1]);
    if (a < 1 || b < a || b > pages.length) throw Error('页码超出范围');
    for (let i = a; i <= b; i++) ids.add(pages[i - 1].id);
  }
  return [...ids];
}
export function annotate(ctx: CanvasRenderingContext2D, p: Page, num: number) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (p.mark || p.logo) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 6);
    ctx.fillStyle = 'rgba(60,70,95,.34)';
    ctx.font = 'bold ' + Math.min(w, h) * 0.09 + 'px sans-serif';
    if (p.logo) ctx.globalAlpha = 0.4;
    stamp(ctx, p.logo, p.mark ?? '', w * 0.9);
    ctx.restore();
  }
  if (p.numbered) {
    ctx.fillStyle = '#222';
    ctx.font = Math.min(w, h) * 0.025 + 'px sans-serif';
    ctx.fillText(
      (p.pattern ?? '{n}').replaceAll('{n}', String(num)),
      w / 2,
      h * (p.position === 'top' ? 0.045 : 0.955),
      w * 0.9,
    );
  }
  ctx.restore();
}
export async function buildPdf(
  pages: Page[],
  sources: PDFDocument[],
  number: (p: Page) => number,
  signal?: AbortSignal,
) {
  const out = await PDFDocument.create();
  for (const p of pages) {
    signal?.throwIfAborted();
    const [page] = await out.copyPages(sources[p.source], [p.index]);
    const angle = (((page.getRotation().angle + p.angle) % 360) + 360) % 360;
    page.setRotation(degrees(angle));
    out.addPage(page);
    if (!p.logo && !p.mark && !p.numbered) continue;
    const { width: w, height: h, x, y } = page.getCropBox();
    const width = angle % 180 ? h : w,
      height = angle % 180 ? w : h;
    const scale = Math.min(2, 1800 / Math.max(w, h));
    const ctx = canvas(width * scale, height * scale);
    annotate(ctx, p, number(p));
    const layer = await out.embedPng(await (await encode(ctx.canvas)).arrayBuffer());
    page.drawImage(layer, {
      width,
      height,
      x: x + ([90, 180].includes(angle) ? w : 0),
      y: y + (angle >= 180 ? h : 0),
      rotate: degrees(angle),
    });
  }
  return new Blob([new Uint8Array(await out.save())], { type: 'application/pdf' });
}
