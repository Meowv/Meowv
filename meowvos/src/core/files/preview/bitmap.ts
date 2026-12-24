import { displaySize, type PreviewInspection } from './index';

// 每次解码使用独立 worker，切换文件或超时即可终止，不让旧任务堵住后面的图片。
export async function decodeBitmap(
  file: File,
  image: Extract<PreviewInspection, { kind: 'image' }>,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./bitmap.worker.ts', import.meta.url), { type: 'module' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: () => void;
  try {
    return await new Promise<ImageBitmap>((resolve, reject) => {
      cancel = () => reject(new Error('Bitmap decode interrupted'));
      signal.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(cancel, 15000);
      worker.onerror = cancel;
      worker.onmessageerror = cancel;
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (data instanceof ImageBitmap) resolve(data);
        else cancel();
      };
      const size = displaySize(image.width, image.height);
      const resize = size.resizeWidth !== image.width || size.resizeHeight !== image.height;
      worker.postMessage({
        blob: image.frame
          ? file.slice(image.frame.offset, image.frame.offset + image.frame.length, image.mime)
          : file.slice(0, file.size, image.mime),
        options: resize ? size : {},
      });
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel!);
    worker.terminate();
  }
}
