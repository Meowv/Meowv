import { defaultT } from '@/i18n';
import { NOTE_LIMITS } from '@/domain/note';

const START_QUALITY = 0.82;
const MIN_QUALITY = 0.5;
const MIN_SHRINK_SIDE = 512;
const SHRINK_FACTOR = 0.75;
const MAX_ATTEMPTS = 14;

function decodeImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(url);
    };
    image.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(image);
    };
    image.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(defaultT('notes.cantInsertImageDecodingFailed')));
    };
    image.src = url;
  });
}

function encodeCanvas(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(defaultT('notes.cantInsertImageEncodingFailed')));
      },
      mime,
      quality,
    );
  });
}

function scaleSize(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const ratio = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

function drawScaled(image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(defaultT('notes.thisBrowserCanTProcessImages'));
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

function hasTransparency(image: HTMLImageElement): boolean {
  const { width, height } = scaleSize(image.naturalWidth, image.naturalHeight, 64);
  const canvas = drawScaled(image, width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  const { data } = context.getImageData(0, 0, width, height);
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] < 250) return true;
  }
  return false;
}

function pickOutputMime(sourceMime: string, transparent: boolean): string {
  if (sourceMime === 'image/jpeg') return 'image/jpeg';
  if (transparent) return 'image/png';
  return 'image/jpeg';
}

export async function compressPastedImage(blob: Blob): Promise<Blob> {
  if (blob.size > NOTE_LIMITS.originals) throw new Error(defaultT('notes.originalImageMustBe20Mb'));
  if (!/^image\/(?:png|jpeg|webp|gif|bmp|avif)$/.test(blob.type))
    throw new Error(defaultT('notes.unsupportedImageFormat'));
  const image = await decodeImage(blob);
  let { width, height } = scaleSize(image.naturalWidth, image.naturalHeight, NOTE_LIMITS.imageSide);
  const transparent = hasTransparency(image);
  const mime = pickOutputMime(blob.type, transparent);
  const lossy = mime !== 'image/png';

  let canvas = drawScaled(image, width, height);
  let quality = START_QUALITY;
  let output = await encodeCanvas(canvas, mime, lossy ? quality : undefined);
  let attempts = 0;

  while (output.size > NOTE_LIMITS.image && attempts < MAX_ATTEMPTS) {
    if (lossy && quality > MIN_QUALITY) {
      quality = Math.max(MIN_QUALITY, Math.round((quality - 0.12) * 100) / 100);
    } else if (width > MIN_SHRINK_SIDE || height > MIN_SHRINK_SIDE) {
      ({ width, height } = scaleSize(width, height, Math.max(width, height) * SHRINK_FACTOR));
      canvas = drawScaled(image, width, height);
      quality = START_QUALITY;
    } else {
      break;
    }
    output = await encodeCanvas(canvas, mime, lossy ? quality : undefined);
    attempts += 1;
  }

  if (output.size > NOTE_LIMITS.image) {
    throw new Error(defaultT('notes.compressedImageStillExceeds1Mb'));
  }
  return output;
}
