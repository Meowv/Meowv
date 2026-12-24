import { ascii } from '../raster';

// 经典 TIFF 的第一页。IFD 常位于像素数据之后，仅读取所需的目录段。
export async function tiffHeader(file: File, head: Uint8Array, signal?: AbortSignal) {
  const order = ascii(head, 0, 2),
    little = order === 'II';
  if (head.length < 8 || (!little && order !== 'MM')) return;
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (v.getUint16(2, little) !== 42) return;
  const offset = v.getUint32(4, little);
  if (offset < 8 || offset + 6 > file.size) return;
  const dir = new DataView(await file.slice(offset, offset + 6 + 512 * 12).arrayBuffer());
  signal?.throwIfAborted();
  const count = dir.getUint16(0, little);
  if (count > 512 || 6 + count * 12 > dir.byteLength) return;
  const tags = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const pos = 2 + 12 * i,
      tag = dir.getUint16(pos, little);
    if (tags.has(tag)) return;
    tags.set(tag, pos);
  }
  function scalar(tag: number, fallback = 0) {
    const at = tags.get(tag);
    if (!at) return fallback;
    if (dir.getUint32(at + 4, little) !== 1) return 0;
    const type = dir.getUint16(at + 2, little);
    return type === 3
      ? dir.getUint16(at + 8, little)
      : type === 4
        ? dir.getUint32(at + 8, little)
        : 0;
  }
  const width = scalar(256),
    height = scalar(257);
  if (!width || !height || !tags.has(273) || !tags.has(279)) return;
  return { width, height, animated: dir.getUint32(2 + count * 12, little) !== 0 };
}
