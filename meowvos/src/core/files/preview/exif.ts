import { ascii, prefix } from '../raster';

export interface PhotoInfo {
  camera?: string;
  taken?: string;
  lens?: string;
  focal?: number;
  aperture?: number;
  exposure?: string;
  iso?: number;
}

// 仅在已有 JPEG 探测缓冲区中查找 APP1，不读图像数据、GPS 或缩略图目录。
export function jpegPhotoInfo(data: Uint8Array): PhotoInfo | undefined {
  if (!prefix(data, [0xff, 0xd8])) return;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let pos = 2; pos + 4 <= data.length;) {
    if (data[pos++] !== 0xff) return;
    while (data[pos] === 0xff) pos++;
    const marker = data[pos++];
    if (marker === 0xda || marker === 0xd9 || pos + 2 > data.length) return;
    if (marker === 1 || (marker !== undefined && marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = view.getUint16(pos);
    if (length < 2 || pos + length > data.length) return;
    if (marker === 0xe1 && length >= 16 && ascii(data, pos + 2, 6) === 'Exif\0\0') {
      return readTiff(data.subarray(pos + 8, pos + length));
    }
    pos += length;
  }
}

function readTiff(bytes: Uint8Array): PhotoInfo | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = ascii(bytes, 0, 2);
  if (order !== 'II' && order !== 'MM') return;
  const u16 = (at: number) => view.getUint16(at, order === 'II');
  const u32 = (at: number) => view.getUint32(at, order === 'II');
  if (u16(2) !== 42) return;
  function directory(at: number) {
    const entries = new Map<number, number>();
    if (at < 8 || at + 2 > bytes.length) return entries;
    const count = u16(at);
    if (count > 512 || at + 2 + 12 * count > bytes.length) return entries;
    for (let i = 0; i < count; i++) {
      const field = at + 2 + 12 * i;
      entries.set(u16(field), field);
    }
    return entries;
  }
  function text(at?: number) {
    if (!at || u16(at + 2) !== 2) return;
    const count = u32(at + 4);
    if (!count || count > 160) return;
    const start = count <= 4 ? at + 8 : u32(at + 8);
    if (start + count > bytes.length) return;
    const value = ascii(bytes, start, count).split('\0')[0]!.trim();
    return /^[ -~]+$/.test(value) ? value : undefined;
  }
  function rational(at?: number) {
    if (!at || u16(at + 2) !== 5 || u32(at + 4) !== 1) return;
    const start = u32(at + 8);
    if (start < 8 || start + 8 > bytes.length) return;
    const numerator = u32(start),
      denominator = u32(start + 4);
    if (numerator && denominator) return numerator / denominator;
  }
  const base = directory(u32(4));
  const pointer = base.get(0x8769);
  const details = directory(
    pointer && u16(pointer + 2) === 4 && u32(pointer + 4) === 1 ? u32(pointer + 8) : 0,
  );
  const make = text(base.get(0x010f));
  const model = text(base.get(0x0110));
  const taken = text(details.get(0x9003));
  const iso = details.get(0x8827);
  const exposure = rational(details.get(0x829a));
  const info: PhotoInfo = {
    camera:
      make && model?.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : [make, model].filter(Boolean).join(' '),
    lens: text(details.get(0xa434)),
    taken: taken?.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3 '),
    iso: iso && u16(iso + 2) === 3 && u32(iso + 4) === 1 ? u16(iso + 8) : undefined,
    focal: rational(details.get(0x920a)),
    aperture: rational(details.get(0x829d)),
    exposure: exposure
      ? (exposure < 1 && Number.isInteger(1 / exposure) ? '1/' + 1 / exposure : String(exposure)) +
        ' s'
      : undefined,
  };
  return Object.values(info).some(Boolean) ? info : undefined;
}
