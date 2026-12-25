import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { canvas } from '../../shared/files';
import { annotate, type Page } from './pages';
export async function reader(data: ArrayBuffer) {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = workerUrl;
  const assets = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/assets/pdf/';
  const task = pdf.getDocument({
    data,
    enableXfa: false,
    useWasm: false,
    maxImageSize: 24000000,
    cMapUrl: assets + 'cmaps/',
    standardFontDataUrl: assets + 'standard_fonts/',
  });
  task.onPassword = () => void task.destroy();
  try {
    return { doc: await task.promise, destroy: () => task.destroy() };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}
export async function render(doc: PDFDocumentProxy, p: Page, num: number, side: number) {
  const page = await doc.getPage(p.index + 1);
  const rotation = (page.rotate + p.angle + 360) % 360;
  const size = page.getViewport({ scale: 1, rotation });
  const viewport = page.getViewport({ scale: side / Math.max(size.width, size.height), rotation });
  const ctx = canvas(viewport.width, viewport.height);
  await page.render({ viewport, canvas: ctx.canvas }).promise;
  annotate(ctx, p, num);
  return ctx.canvas;
}
