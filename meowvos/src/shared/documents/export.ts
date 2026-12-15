import { defaultT } from '@/i18n';
import { safeName } from '@/core/files/browser';
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.download = safeName(name);
    a.href = url;
    a.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
export function checkPixels(width: number, height: number, scale = 1) {
  if (
    !Number.isFinite(width + height + scale) ||
    width <= 0 ||
    height <= 0 ||
    scale <= 0 ||
    Math.max(width, height) * scale > 12000 ||
    width * height * scale * scale > 24000000
  )
    throw new Error(defaultT('documents.tooLarge'));
}
export async function canvasFile(canvas: HTMLCanvasElement, format: string) {
  const type = 'image/' + (format === 'jpg' ? 'jpeg' : format);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob?.type === type ? resolve(blob) : reject(new Error(defaultT('documents.unsupported'))),
      type,
      0.94,
    ),
  );
}
export async function exportSvg(svg: string, format: string, scale: number, background: string) {
  const el = new DOMParser().parseFromString(svg, 'image/svg+xml')
    .documentElement as unknown as SVGSVGElement;
  const { width, height } = el.viewBox.baseVal;
  checkPixels(width, height, scale);
  el.setAttribute('width', String(Math.ceil(width * scale)));
  el.setAttribute('height', String(Math.ceil(height * scale)));
  el.style.maxWidth = 'none';
  if (background) el.style.backgroundColor = background;
  const blob = new Blob([new XMLSerializer().serializeToString(el)], { type: 'image/svg+xml' });
  if (format === 'svg') return blob;
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  try {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d')!;
    if (background || format === 'jpg' || format === 'pdf') {
      ctx.fillStyle = background || 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (format === 'pdf') {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({
        orientation: width > height ? 'landscape' : 'portrait',
        unit: 'pt',
        format: [width, height],
      });
      pdf.addImage(canvas, 'PNG', 0, 0, width, height);
      return pdf.output('blob');
    }
    return await canvasFile(canvas, format);
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
