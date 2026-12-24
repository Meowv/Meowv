import { ascii, prefix, rasterHeader } from '../raster';

export function bitmapHeader(data: Uint8Array, size: number) {
  if (data.length < 54 || ascii(data, 0, 2) !== 'BM') return;
  const view = new DataView(data.buffer, data.byteOffset, data.length);
  const offset = view.getUint32(10, true);
  const width = view.getInt32(18, true),
    height = Math.abs(view.getInt32(22, true));
  const bits = view.getUint16(28, true);
  if (
    view.getUint32(2, true) !== size ||
    view.getUint32(14, true) !== 40 ||
    offset < 54 ||
    width <= 0 ||
    !height ||
    view.getUint16(26, true) !== 1 ||
    ![24, 32].includes(bits) ||
    view.getUint32(30, true) !== 0 ||
    offset + Math.ceil((width * bits) / 32) * 4 * height > size
  )
    return;
  return { width, height, animated: false };
}

// 只解码选中的 PNG 帧，避免浏览器另选一帧绕过尺寸检查。
export async function iconFrame(data: Uint8Array, file: File, signal?: AbortSignal) {
  if (data.length < 6 || !prefix(data, [0, 0, 1, 0])) return;
  const view = new DataView(data.buffer, data.byteOffset, data.length);
  const count = view.getUint16(4, true),
    end = 6 + 16 * count;
  if (!count || count > 64 || end > data.length) return;
  const frames = [];
  for (let pos = 6; pos < end; pos += 16) {
    const width = data[pos] || 256,
      height = data[pos + 1] || 256;
    const length = view.getUint32(pos + 8, true),
      offset = view.getUint32(pos + 12, true);
    if (data[pos + 3] || offset < end || !length || offset + length > file.size) return;
    frames.push({ width, height, length, offset });
  }
  for (const frame of frames.sort((a, b) => b.width * b.height - a.width * a.height)) {
    signal?.throwIfAborted();
    const { offset, length, width, height } = frame;
    const head = new Uint8Array(
      await file.slice(offset, offset + Math.min(length, 64)).arrayBuffer(),
    );
    signal?.throwIfAborted();
    const header = rasterHeader('image/png', head);
    if (header && header.width === width && header.height === height && length >= 45) return frame;
  }
}
