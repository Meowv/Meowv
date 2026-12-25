import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

type Outline = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>;
export function flattenOutline(items: Outline) {
  const entries: { title: string; depth: number; dest: string | unknown[] | null }[] = [];
  function visit(nodes: Outline, depth: number) {
    if (depth > 32) return;
    for (const node of nodes) {
      if (entries.length >= 2000) return;
      entries.push({ title: node.title, depth, dest: node.dest });
      if (node.items?.length) visit(node.items, depth + 1);
    }
  }
  visit(items, 0);
  return entries;
}

// 逐页绘制，限制打印和侧栏额外占用的像素数。
export async function drawPdfPage(
  doc: PDFDocumentProxy,
  num: number,
  canvas: HTMLCanvasElement,
  side: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const page = await doc.getPage(num);
  signal.throwIfAborted();
  const base = page.getViewport({ scale: 1 });
  const scale = side / Math.max(base.width, base.height);
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError();
  const viewport = page.getViewport({ scale });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const task: RenderTask = page.render({ canvas, viewport, annotationMode: 0 });
  const cancel = () => task.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

export async function printPdf(
  doc: PDFDocumentProxy,
  first: number,
  last: number,
  signal: AbortSignal,
) {
  if (
    !Number.isInteger(first) ||
    !Number.isInteger(last) ||
    first < 1 ||
    last < first ||
    last > doc.numPages ||
    last - first >= 32
  )
    throw new RangeError();
  const output = document.createElement('div');
  output.className = 'preview-print';
  const side = Math.min(2000, Math.floor(Math.sqrt(32000000 / (last - first + 1))));
  try {
    for (let i = first; i <= last; i++) {
      const canvas = document.createElement('canvas');
      output.append(canvas);
      await drawPdfPage(doc, i, canvas, side, signal);
    }
    signal.throwIfAborted();
    document.body.append(output);
    window.print();
  } finally {
    output.remove();
  }
}
