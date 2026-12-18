import { displaySize, rasterHeader, RASTER_LIMITS, withinImageBudget } from '@/core/files/raster';
import { imageMime } from '@/domain/fileFormats';

function bmp(bytes: Uint8Array) {
  if (bytes.length < 26 || bytes[0] !== 66 || bytes[1] !== 77) return;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = data.getUint32(14, true);
  if (header === 12) return { width: data.getUint16(18, true), height: data.getUint16(20, true) };
  if (header >= 40)
    return { width: data.getInt32(18, true), height: Math.abs(data.getInt32(22, true)) };
}

const types = [...new Set(Object.values(imageMime)), 'image/bmp'];
export async function bookBitmap(blob: Blob, targetSide: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (blob.size > RASTER_LIMITS.imageBytes) throw new Error('图片过大');
  const bytes = new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer());
  signal?.throwIfAborted();
  for (const mime of types) {
    if (blob.type && blob.type !== 'application/octet-stream' && blob.type !== mime) continue;
    const header = mime === 'image/bmp' ? bmp(bytes) : rasterHeader(mime, bytes);
    if (!header) continue;
    const { width, height } = header;
    if (!withinImageBudget(width, height)) break;
    const scale = Math.min(1, targetSide / Math.max(width, height));
    const size = displaySize(width * scale, height * scale);
    const bitmap = await createImageBitmap(blob.slice(0, blob.size, mime), size);
    if (
      signal?.aborted ||
      !bitmap.width ||
      !bitmap.height ||
      Math.max(bitmap.width, bitmap.height) > RASTER_LIMITS.displayMaxSide ||
      bitmap.width * bitmap.height > RASTER_LIMITS.displayMaxPixels
    ) {
      bitmap.close();
      signal?.throwIfAborted();
      break;
    }
    return bitmap;
  }
  throw new Error('书籍图片格式无效或尺寸过大');
}
