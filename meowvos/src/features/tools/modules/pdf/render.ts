import { defaultT } from '@/i18n';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { canvas } from '../../shared/files';
import { annotate, type Page } from './pages';

export class PdfPasswordError extends Error {
  wrong: boolean;
  constructor(wrong = false) {
    super(
      wrong
        ? defaultT('tools.pdf.incorrectPdfPasswordTryAgain')
        : defaultT('tools.pdf.enterThePasswordToUnlockThis'),
    );
    this.name = 'PdfPasswordError';
    this.wrong = wrong;
  }
}

export async function reader(data: ArrayBuffer, password?: string) {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = workerUrl;
  const assets = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/assets/pdf/';
  const task = pdf.getDocument({
    data,
    password: password || undefined,
    enableXfa: false,
    useWasm: false,
    maxImageSize: 24000000,
    cMapUrl: assets + 'cmaps/',
    standardFontDataUrl: assets + 'standard_fonts/',
  });
  let pwFailure: PdfPasswordError | undefined;
  task.onPassword = (_callback: (password: string) => void, reason: number) => {
    pwFailure = new PdfPasswordError(reason === 2 || (!!password && reason === 2));
    void task.destroy();
  };
  try {
    return { doc: await task.promise, destroy: () => task.destroy() };
  } catch (error) {
    await task.destroy();
    if (pwFailure) throw pwFailure;
    const code = (error as { name?: string } | undefined)?.name;
    if (code === 'PasswordException') throw new PdfPasswordError(!!password);
    throw error;
  }
}

/** 检测字节流是否包含加密字典标记，区分普通损坏与密码保护。 */
export function looksEncrypted(bytes: ArrayBuffer): boolean {
  const data = new Uint8Array(bytes);
  const needle = [47, 69, 110, 99, 114, 121, 112, 116]; // "/Encrypt"
  const starts = [0, Math.max(0, data.length - 65536)];
  for (const start of starts) {
    const end = Math.min(data.length - needle.length, start + 65536);
    for (let i = start; i < end; i++) {
      let match = true;
      for (let k = 0; k < needle.length; k++) {
        if (data[i + k] !== needle[k]) {
          match = false;
          break;
        }
      }
      if (match) return true;
    }
  }
  return false;
}

export async function renderBase(doc: PDFDocumentProxy, p: Page, side: number, zoom = 0) {
  const page = await doc.getPage(p.index + 1);
  const rotation = (((page.rotate + p.angle) % 360) + 360) % 360;
  const size = page.getViewport({ scale: 1, rotation });
  const scale = zoom > 0 ? zoom : side / Math.max(size.width, size.height);
  const viewport = page.getViewport({ scale, rotation });
  const ctx = canvas(viewport.width, viewport.height);
  await page.render({ viewport, canvas: ctx.canvas }).promise;
  return { ctx, ptScale: viewport.width / size.width };
}

export async function render(
  doc: PDFDocumentProxy,
  p: Page,
  num: number,
  side: number,
  total = 1,
  zoom = 0,
) {
  const { ctx, ptScale } = await renderBase(doc, p, side, zoom);
  annotate(ctx, p, num, ptScale, total);
  return ctx.canvas;
}
