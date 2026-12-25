import { canvas, encode } from '../../shared/files';
import { paint, type Asset } from './paint';
export async function documentFrom(
  items: Asset[],
  a4: boolean,
  margin: number,
  signal: AbortSignal,
) {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  for (const item of items) {
    signal.throwIfAborted();
    const c = await paint(item);
    const image = await pdf.embedPng(await (await encode(c)).arrayBuffer());
    const page = pdf.addPage(
      a4
        ? c.width > c.height
          ? [842, 595]
          : [595, 842]
        : [c.width + 2 * margin, c.height + 2 * margin],
    );
    const { width: w, height: h } = page.getSize();
    const { width, height } = image.scaleToFit(w - 2 * margin, h - 2 * margin);
    page.drawImage(image, { width, height, x: (w - width) / 2, y: (h - height) / 2 });
  }
  return new File([new Uint8Array(await pdf.save())], 'images.pdf', { type: 'application/pdf' });
}
export async function animate(
  items: Asset[],
  video: HTMLVideoElement | undefined,
  options: { start: number; end: number; fps: number; side: number; loop: boolean; bg: string },
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  const { createGifAnimationEncoder } = await import('./gif');
  const { start, end, fps, side, loop, bg } = options;
  const count = video ? Math.ceil((end - start) * fps) : items.length;
  if (
    !(
      fps >= 1 &&
      fps <= 30 &&
      count >= 1 &&
      count <= (video ? 180 : 50) &&
      side >= 1 &&
      side <= 720
    ) ||
    (video && (!(start >= 0) || end > video.duration))
  )
    throw Error('检查片段和尺寸，视频最多 180 帧，图片最多 50 帧');
  const first = video ?? (await paint(items[0], false, side));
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
    loop: loop ? 0 : null,
    profile: video ? 'video' : 'image-sequence',
    signal,
  });
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted();
    progress('编码 ' + (i + 1) + ' / ' + count);
    if (video)
      await new Promise<void>((resolve, reject) => {
        const done = () => {
          clearTimeout(timer);
          video.onseeked = null;
          signal.removeEventListener('abort', fail);
        };
        const fail = () => {
          done();
          reject(Error('无法读取视频帧'));
        };
        const timer = setTimeout(fail, 6000);
        video.onseeked = () => {
          done();
          resolve();
        };
        signal.addEventListener('abort', fail);
        video.currentTime = start + i / fps;
      });
    const frame = video ?? (await paint(items[i], false, side));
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
