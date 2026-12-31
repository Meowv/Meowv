import { defaultT } from '@/i18n';
import { canvas, encode } from '../../shared/files';
import { paint, type Asset } from './paint';

export interface PdfExportOptions {
  paper: 'auto' | 'a3' | 'a4' | 'a5' | 'letter';
  orientation: 'auto' | 'portrait' | 'landscape';
  fit: 'contain' | 'cover' | 'original';
  marginMm: number;
  quality: number;
}

const PAPER_PT: Record<Exclude<PdfExportOptions['paper'], 'auto'>, [number, number]> = {
  a3: [841.89, 1190.55],
  a4: [595.28, 841.89],
  a5: [419.53, 595.28],
  letter: [612, 792],
};

export async function documentFrom(items: Asset[], options: PdfExportOptions, signal: AbortSignal) {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const margin = (options.marginMm * 72) / 25.4;
  if (margin < 0 || margin > 150) throw new Error(defaultT('tools.image.marginsMustBe0150Mm'));
  for (const item of items) {
    signal.throwIfAborted();
    const c = await paint(item, true);
    const bytes = await (await encode(c, 'image/jpeg', options.quality)).arrayBuffer();
    const image = await pdf.embedJpg(bytes);
    let pageW: number, pageH: number;
    if (options.paper === 'auto') {
      pageW = Math.max(1, (c.width * 72) / 96 + margin * 2);
      pageH = Math.max(1, (c.height * 72) / 96 + margin * 2);
    } else {
      [pageW, pageH] = PAPER_PT[options.paper];
    }
    const landscape =
      options.orientation === 'auto' ? c.width > c.height : options.orientation === 'landscape';
    if (options.paper !== 'auto') {
      if (landscape && pageW < pageH) [pageW, pageH] = [pageH, pageW];
      else if (!landscape && pageW > pageH) [pageW, pageH] = [pageH, pageW];
    }
    const page = pdf.addPage([pageW, pageH]);
    const availW = Math.max(1, pageW - 2 * margin),
      availH = Math.max(1, pageH - 2 * margin);
    let width: number, height: number;
    if (options.fit === 'original') {
      const ratio = Math.min(1, availW / ((c.width * 72) / 96), availH / ((c.height * 72) / 96));
      width = ((c.width * 72) / 96) * ratio;
      height = ((c.height * 72) / 96) * ratio;
    } else {
      const scale =
        options.fit === 'cover'
          ? Math.max(availW / image.width, availH / image.height)
          : Math.min(availW / image.width, availH / image.height);
      width = image.width * scale;
      height = image.height * scale;
    }
    page.drawImage(image, {
      width,
      height,
      x: (pageW - width) / 2,
      y: (pageH - height) / 2,
    });
  }
  return new File([new Uint8Array(await pdf.save())], 'images.pdf', { type: 'application/pdf' });
}

export async function animate(
  items: Asset[],
  video: HTMLVideoElement | undefined,
  options: {
    start: number;
    end: number;
    fps: number;
    side: number;
    loop: boolean;
    loopCount?: number;
    bg: string;
  },
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  const { createGifAnimationEncoder } = await import('./gif');
  const { start, end, fps, side, loop, bg } = options;
  const count = video ? Math.floor((end - start) * fps) + 1 : items.length;
  if (
    !(
      fps >= 1 &&
      fps <= 30 &&
      count >= 1 &&
      count <= (video ? 180 : 50) &&
      side >= 1 &&
      side <= 720
    ) ||
    (video && (!(start >= 0) || !(end > start) || end > video.duration + 0.05))
  )
    throw Error(defaultT('tools.image.checkDurationAndDimensionsVideoMust'));

  const loopValue =
    options.loopCount !== undefined
      ? options.loopCount <= 0
        ? 0
        : options.loopCount === 1
          ? null
          : Math.max(0, Math.round(options.loopCount) - 1)
      : loop
        ? 0
        : null;

  const first = video ?? (await paint(items[0]!, false, side));
  const w = video?.videoWidth ?? first.width,
    h = video?.videoHeight ?? first.height;
  const s = side / Math.max(w, h);
  const width = Math.max(1, Math.round(w * s)),
    height = Math.max(1, Math.round(h * s));
  const context = canvas(width, height);
  const encoder = createGifAnimationEncoder({
    width,
    height,
    delayMs: 1000 / fps,
    loop: loopValue,
    profile: video ? 'video' : 'image-sequence',
    signal,
  });
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted();
    progress(defaultT('tools.image.encoding') + (i + 1) + ' / ' + count);
    if (video) {
      await new Promise<void>((resolve, reject) => {
        const done = () => {
          clearTimeout(timer);
          video.onseeked = null;
          signal.removeEventListener('abort', fail);
        };
        const fail = () => {
          done();
          reject(Error(defaultT('tools.image.cantReadVideoFrame')));
        };
        const timer = setTimeout(fail, 6000);
        video.onseeked = () => {
          done();
          resolve();
        };
        signal.addEventListener('abort', fail);
        video.currentTime = Math.min(video.duration || end, start + i / fps);
      });
    }
    const frame = video ?? (await paint(items[i]!, false, side));
    const fw = video?.videoWidth ?? frame.width,
      fh = video?.videoHeight ?? frame.height;
    const scale = Math.min(width / fw, height / fh);
    context.fillStyle = bg;
    context.fillRect(0, 0, width, height);
    context.drawImage(
      frame,
      (width - fw * scale) / 2,
      (height - fh * scale) / 2,
      fw * scale,
      fh * scale,
    );
    encoder.addFrame({ width, height, data: context.getImageData(0, 0, width, height).data });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return encoder.finish();
}
