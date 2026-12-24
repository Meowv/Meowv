export const RASTER_LIMITS = {
  imageBytes: 32 * 1024 * 1024,
  imageMaxPixels: 32_000_000,
  imageMaxSide: 12_000,
  displayMaxPixels: 8_000_000,
  displayMaxSide: 4096,
} as const;
export type ImageHeader = { width: number; height: number; animated: boolean };

export const ascii = (data: Uint8Array, offset: number, length: number) =>
  String.fromCharCode(...data.subarray(offset, offset + length));

export function prefix(data: Uint8Array, bytes: readonly number[], offset = 0) {
  return (
    offset + bytes.length <= data.length && bytes.every((byte, i) => data[offset + i] === byte)
  );
}

function view(data: Uint8Array) {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

export function withinImageBudget(width: number, height: number) {
  return (
    width > 0 &&
    height > 0 &&
    width <= RASTER_LIMITS.imageMaxSide &&
    height <= RASTER_LIMITS.imageMaxSide &&
    width * height <= RASTER_LIMITS.imageMaxPixels
  );
}

export function displaySize(width: number, height: number) {
  const scale = Math.min(
    1,
    RASTER_LIMITS.displayMaxSide / Math.max(width, height),
    Math.sqrt(RASTER_LIMITS.displayMaxPixels / (width * height)),
  );
  return {
    resizeWidth: Math.max(1, Math.floor(width * scale)),
    resizeHeight: Math.max(1, Math.floor(height * scale)),
  };
}

function png(data: Uint8Array): ImageHeader | undefined {
  if (
    data.length < 33 ||
    !prefix(data, [137, 80, 78, 71, 13, 10, 26, 10]) ||
    ascii(data, 12, 4) !== 'IHDR'
  )
    return;
  const v = view(data);
  if (v.getUint32(8) !== 13) return;
  let animated = false;
  for (let offset = 33; offset + 8 <= data.length;) {
    const type = ascii(data, offset + 4, 4);
    if (type === 'acTL') animated = true;
    if (type === 'IDAT' || type === 'IEND') break;
    offset += 12 + v.getUint32(offset);
  }
  return { width: v.getUint32(16), height: v.getUint32(20), animated };
}

function gif(data: Uint8Array, full = false): ImageHeader | undefined {
  if (data.length < 13 || !['GIF87a', 'GIF89a'].includes(ascii(data, 0, 6))) return;
  const v = view(data);
  const width = v.getUint16(6, true);
  const height = v.getUint16(8, true);
  // Find the first image descriptor within the sniff budget. The logical screen alone
  // does not bound the dimensions declared by the first image.
  let offset = 13 + (data[10]! & 128 ? 3 * 2 ** ((data[10]! & 7) + 1) : 0);
  let frames = 0;
  while (offset < data.length) {
    if (full && data[offset] === 0x3b && frames > 1 && offset + 1 === data.length)
      return { width, height, animated: true };
    if (data[offset] === 0x2c && offset + 10 <= data.length) {
      const left = v.getUint16(offset + 1, true);
      const top = v.getUint16(offset + 3, true);
      const frameWidth = v.getUint16(offset + 5, true);
      const frameHeight = v.getUint16(offset + 7, true);
      if (!frameWidth || !frameHeight || left + frameWidth > width || top + frameHeight > height)
        return;
      if (!full) return { width, height, animated: true };
      // Bound native playback by the cumulative cost of fully composited frames.
      if (++frames > 300 || frames * width * height > RASTER_LIMITS.displayMaxPixels) return;
      const flags = data[offset + 9]!;
      offset += 10 + (flags & 128 ? 3 * 2 ** ((flags & 7) + 1) : 0);
      offset++; // LZW minimum code size
    } else if (data[offset] === 0x21) offset += 2;
    else return;
    while (offset < data.length && data[offset] !== 0) offset += 1 + data[offset]!;
    offset++;
  }
}

export async function playableGif(file: File) {
  if (file.size > RASTER_LIMITS.imageBytes) return false;
  const header = gif(new Uint8Array(await file.slice(0, file.size).arrayBuffer()), true);
  return !!header && Math.max(header.width, header.height) <= RASTER_LIMITS.displayMaxSide;
}

function jpeg(data: Uint8Array): ImageHeader | undefined {
  if (!prefix(data, [0xff, 0xd8])) return;
  const v = view(data);
  const sof = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  for (let offset = 2; offset < data.length;) {
    if (data[offset++] !== 0xff) return;
    while (data[offset] === 0xff) offset++;
    const marker = data[offset++];
    if (marker === undefined || marker === 0xda || marker === 0xd9 || offset + 2 > data.length)
      return;
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = v.getUint16(offset);
    if (length < 2 || offset + length > data.length) return;
    if (sof.has(marker)) {
      if (length < 8) return;
      return { width: v.getUint16(offset + 5), height: v.getUint16(offset + 3), animated: false };
    }
    offset += length;
  }
}

function webp(data: Uint8Array): ImageHeader | undefined {
  if (data.length < 30 || ascii(data, 0, 4) !== 'RIFF' || ascii(data, 8, 4) !== 'WEBP') return;
  const kind = ascii(data, 12, 4);
  const v = view(data);
  const size = v.getUint32(16, true);
  if (kind === 'VP8X' && size === 10) {
    const u24 = (p: number) => data[p]! | (data[p + 1]! << 8) | (data[p + 2]! << 16);
    return { width: u24(24) + 1, height: u24(27) + 1, animated: !!(data[20]! & 2) };
  }
  if (
    kind === 'VP8 ' &&
    size >= 10 &&
    (data[20]! & 1) === 0 &&
    prefix(data, [0x9d, 0x01, 0x2a], 23)
  )
    return {
      width: v.getUint16(26, true) & 0x3fff,
      height: v.getUint16(28, true) & 0x3fff,
      animated: false,
    };
  if (kind === 'VP8L' && size >= 5 && data[20] === 0x2f) {
    const packed = v.getUint32(21, true);
    return {
      width: (packed & 0x3fff) + 1,
      height: ((packed >>> 14) & 0x3fff) + 1,
      animated: false,
    };
  }
}

type Box = { type: string; content: number; end: number };
function* boxes(data: Uint8Array, start: number, end: number): Generator<Box> {
  const v = view(data);
  for (let offset = start; offset + 8 <= end;) {
    let size = v.getUint32(offset);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end || v.getUint32(offset + 8) !== 0) return;
      size = v.getUint32(offset + 12);
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header || offset + size > end) return;
    yield { type: ascii(data, offset + 4, 4), content: offset + header, end: offset + size };
    offset += size;
  }
}

export function brands(data: Uint8Array) {
  const head = boxes(data, 0, data.length).next().value as Box | undefined;
  if (!head || head.type !== 'ftyp' || head.end - head.content < 8) return [];
  const result = [ascii(data, head.content, 4)];
  for (let offset = head.content + 8; offset + 4 <= head.end; offset += 4)
    result.push(ascii(data, offset, 4));
  return result;
}

function avif(data: Uint8Array): ImageHeader | undefined {
  const types = brands(data);
  if (!types.includes('avif') || types.includes('avis')) return;
  return primaryImage(data);
}
function heif(data: Uint8Array) {
  const types = brands(data);
  if (
    !types.some((t) => ['heic', 'heix', 'hevc', 'hevx', 'mif1'].includes(t)) ||
    types.some((t) => ['avis', 'avif', 'msf1'].includes(t))
  )
    return;
  return primaryImage(data);
}
function primaryImage(data: Uint8Array): ImageHeader | undefined {
  const v = view(data);
  const meta = [...boxes(data, 0, data.length)].find((box) => box.type === 'meta');
  if (!meta) return;
  const metaBoxes = [...boxes(data, meta.content + 4, meta.end)];
  const iprp = metaBoxes.find((box) => box.type === 'iprp');
  const pitm = metaBoxes.find((box) => box.type === 'pitm');
  if (!iprp || !pitm || pitm.content + 6 > pitm.end) return;
  const itemId =
    data[pitm.content] === 0
      ? v.getUint16(pitm.content + 4)
      : pitm.content + 8 <= pitm.end
        ? v.getUint32(pitm.content + 4)
        : -1;
  const props = [...boxes(data, iprp.content, iprp.end)];
  const ipco = props.find((box) => box.type === 'ipco');
  if (!ipco || itemId < 0) return;
  const allProps = [...boxes(data, ipco.content, ipco.end)];
  let selected: ImageHeader | undefined;
  // Only trust a dimension property associated with the actual primary item.
  for (const ipma of props.filter((box) => box.type === 'ipma')) {
    if (ipma.content + 8 > ipma.end) return;
    const version = data[ipma.content];
    const twoByteProperties = !!(data[ipma.content + 3]! & 1);
    const entries = v.getUint32(ipma.content + 4);
    let cursor = ipma.content + 8;
    for (let i = 0; i < entries; i++) {
      const idBytes = version === 0 ? 2 : 4;
      if (cursor + idBytes + 1 > ipma.end) return;
      const id = idBytes === 2 ? v.getUint16(cursor) : v.getUint32(cursor);
      cursor += idBytes;
      const count = data[cursor++]!;
      for (let j = 0; j < count; j++) {
        const propertyBytes = twoByteProperties ? 2 : 1;
        if (cursor + propertyBytes > ipma.end) return;
        const index = twoByteProperties ? v.getUint16(cursor) & 0x7fff : data[cursor]! & 0x7f;
        cursor += propertyBytes;
        const property = allProps[index - 1];
        if (id !== itemId || !property || property.type !== 'ispe') continue;
        if (property.content + 12 > property.end || selected) return;
        selected = {
          width: v.getUint32(property.content + 4),
          height: v.getUint32(property.content + 8),
          animated: false,
        };
      }
    }
  }
  return selected;
}

const imageReaders = {
  'image/jpeg': jpeg,
  'image/png': png,
  'image/gif': gif,
  'image/webp': webp,
  'image/avif': avif,
  'image/heic': heif,
  'image/heif': heif,
};

export function rasterHeader(mime: string, bytes: Uint8Array) {
  if (!Object.hasOwn(imageReaders, mime)) return;
  return imageReaders[mime as keyof typeof imageReaders](bytes);
}
