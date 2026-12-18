export const PREVIEW_LIMITS = {
  sniffBytes: 64 * 1024,
  imageBytes: 32 * 1024 * 1024,
  imageMaxPixels: 32_000_000,
  imageMaxSide: 12_000,
  displayMaxPixels: 8_000_000,
  displayMaxSide: 4096,
  textChunkBytes: 256 * 1024,
  textMaxBytes: 8 * 1024 * 1024,
} as const;

export type PreviewEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';
export type PreviewInfoReason =
  | 'unsupported'
  | 'unsafe'
  | 'office'
  | 'officeLegacy'
  | 'officeMacro'
  | 'odf'
  | 'pdf'
  | 'unrecognized'
  | 'limit'
  | 'read-failed';
type ImageHeader = { width: number; height: number; animated: boolean };

export type PreviewInspection =
  | ({ kind: 'image'; mime: string } & ImageHeader)
  | { kind: 'media'; mime: string; media: 'audio' | 'video' }
  | { kind: 'text'; encoding: PreviewEncoding }
  | { kind: 'info'; reason: PreviewInfoReason };

const imageMime = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
} as const;

const mediaKind = {
  mp4: { mime: 'video/mp4', media: 'video' },
  webm: { mime: 'video/webm', media: 'video' },
  mp3: { mime: 'audio/mpeg', media: 'audio' },
  wav: { mime: 'audio/wav', media: 'audio' },
  m4a: { mime: 'audio/mp4', media: 'audio' },
  ogg: { mime: 'audio/ogg', media: 'audio' },
  oga: { mime: 'audio/ogg', media: 'audio' },
  opus: { mime: 'audio/ogg', media: 'audio' },
} as const;

const textExtensions = new Set([
  'txt',
  'log',
  'csv',
  'tsv',
  'json',
  'jsonc',
  'ndjson',
  'xml',
  'yaml',
  'yml',
  'md',
  'markdown',
  'mdown',
  'mkd',
  'mmd',
  'mermaid',
  'mind',
  'excalidraw',
  'css',
  'scss',
  'less',
  'cs',
  'c',
  'h',
  'cpp',
  'hpp',
  'java',
  'kt',
  'rs',
  'go',
  'swift',
  'sql',
  'rst',
  'adoc',
]);

const officeExtensions = new Set([
  'docx',
  'dotx',
  'xlsx',
  'xltx',
  'pptx',
  'potx',
  'ppsx',
  'rtf',
  'pages',
  'numbers',
  'keynote',
]);

const blockedExtensions = new Set([
  'svg',
  'svgz',
  'html',
  'htm',
  'xhtml',
  'mhtml',
  'mht',
  'hta',
  'xsl',
  'xslt',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'sh',
  'fish',
  'zsh',
  'bash',
  'ps1',
  'bat',
  'cmd',
  'vbs',
  'py',
  'rb',
  'php',
  'pl',
  'lua',
  'exe',
  'dll',
  'com',
  'msi',
  'app',
  'bin',
  'wasm',
  'jar',
  'dex',
  'apk',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'ttc',
  'eot',
  'pem',
  'key',
  'p12',
  'pfx',
  'ppk',
  'keystore',
  'env',
]);

const blockedNames =
  /^(?:\.env(?:\.|$)|\.npmrc$|\.netrc$|\.git-credentials$|\.pypirc$|id_(?:rsa|dsa|ecdsa|ed25519)(?:$|\.))/i;
const blockedMime =
  /^(?:image\/svg\+xml|text\/(?:html|javascript|ecmascript|x-shellscript)|application\/(?:xhtml\+xml|javascript|ecmascript|x-sh|x-msdownload|x-pem-file))(?:$|;)/i;
const officeMime =
  /^(?:application\/(?:msword|rtf|vnd\.(?:ms-(?:word|excel|powerpoint)|openxmlformats-officedocument|oasis\.opendocument)))/i;

function ownKey<T extends object>(table: T, key: string): key is keyof T & string {
  return Object.prototype.hasOwnProperty.call(table, key);
}

const ascii = (data: Uint8Array, offset: number, length: number) =>
  String.fromCharCode(...data.subarray(offset, offset + length));

function prefix(data: Uint8Array, bytes: readonly number[], offset = 0) {
  return (
    offset + bytes.length <= data.length && bytes.every((byte, i) => data[offset + i] === byte)
  );
}

function view(data: Uint8Array) {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

function withinImageBudget(width: number, height: number) {
  return (
    width > 0 &&
    height > 0 &&
    width <= PREVIEW_LIMITS.imageMaxSide &&
    height <= PREVIEW_LIMITS.imageMaxSide &&
    width * height <= PREVIEW_LIMITS.imageMaxPixels
  );
}

export function displaySize(width: number, height: number) {
  const scale = Math.min(
    1,
    PREVIEW_LIMITS.displayMaxSide / Math.max(width, height),
    Math.sqrt(PREVIEW_LIMITS.displayMaxPixels / (width * height)),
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
      if (++frames > 300 || frames * width * height > PREVIEW_LIMITS.displayMaxPixels) return;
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
  if (file.size > PREVIEW_LIMITS.imageBytes) return false;
  const header = gif(new Uint8Array(await file.slice(0, file.size).arrayBuffer()), true);
  return !!header && Math.max(header.width, header.height) <= PREVIEW_LIMITS.displayMaxSide;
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

function brands(data: Uint8Array) {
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
};

function matchMedia(data: Uint8Array, mime: string) {
  if (mime === 'video/mp4' || mime === 'audio/mp4') {
    const types = brands(data);
    if (
      types.some((type) => ['avif', 'avis', 'heic', 'heix', 'hevc', 'mif1', 'msf1'].includes(type))
    )
      return false;
    return types.some((type) =>
      [
        'isom',
        'iso2',
        'iso3',
        'iso4',
        'iso5',
        'iso6',
        'mp41',
        'mp42',
        'avc1',
        'M4A ',
        'M4V ',
        'dash',
        'cmfc',
        'cmfs',
      ].includes(type),
    );
  }
  if (mime === 'video/webm') {
    const id = [0x42, 0x82];
    if (!prefix(data, [0x1a, 0x45, 0xdf, 0xa3])) return false;
    // DocType is inside the small EBML header, not arbitrary media payload.
    const sizeLead = data[4] ?? 0;
    let width = 1;
    while (width <= 4 && !(sizeLead & (0x80 >>> (width - 1)))) width++;
    if (width > 4 || data.length < 4 + width) return false;
    let headerSize = sizeLead & ((0x80 >>> (width - 1)) - 1);
    for (let i = 1; i < width; i++) headerSize = headerSize * 256 + data[4 + i]!;
    const start = 4 + width;
    const end = start + headerSize;
    if (end > data.length) return false;
    for (let i = start; i + 7 <= end; i++) {
      if (prefix(data, id, i) && data[i + 2] === 0x84 && ascii(data, i + 3, 4) === 'webm')
        return true;
    }
    return false;
  }
  if (mime === 'audio/wav') return ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 4) === 'WAVE';
  if (mime === 'audio/mpeg') {
    return (
      (data.length >= 10 && ascii(data, 0, 3) === 'ID3') ||
      (data.length >= 4 &&
        data[0] === 0xff &&
        (data[1]! & 0xe0) === 0xe0 &&
        (data[1]! & 0x06) !== 0 &&
        (data[2]! & 0xf0) !== 0xf0 &&
        (data[2]! & 0x0c) !== 0x0c)
    );
  }
  if (mime === 'audio/ogg') {
    if (data.length < 28 || ascii(data, 0, 4) !== 'OggS' || data[4] !== 0 || !(data[5]! & 2))
      return false;
    const packet = 27 + data[26]!;
    return (
      ascii(data, packet, 8) === 'OpusHead' ||
      (data[packet] === 1 && ascii(data, packet + 1, 6) === 'vorbis')
    );
  }
  return false;
}

function encodingOf(data: Uint8Array): PreviewEncoding {
  if (prefix(data, [0xff, 0xfe])) return 'utf-16le';
  if (prefix(data, [0xfe, 0xff])) return 'utf-16be';
  return 'utf-8';
}

function hasBinaryControls(text: string) {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code <= 8 || code === 11 || (code >= 14 && code <= 31) || code === 127) return true;
  }
  return false;
}
const activeText =
  /^\s*(?:#!|-----BEGIN [^-\r\n]*PRIVATE KEY-----|(?:<\?xml[^>]*>\s*)?(?:<!doctype\s+(?:html|svg)\b|<(?:html|svg|script|iframe|object|embed)\b))/i;

function info(reason: PreviewInfoReason): PreviewInspection {
  return { kind: 'info', reason };
}

export async function inspectPreview(file: File, signal?: AbortSignal): Promise<PreviewInspection> {
  signal?.throwIfAborted();
  const lowerName = file.name.toLowerCase();
  const lastDot = lowerName.lastIndexOf('.');
  const ext = lastDot < 0 ? '' : lowerName.slice(lastDot + 1);
  const mime = file.type.toLowerCase().split(';')[0]!.trim();
  if (lowerName.endsWith('.floorplan.json')) return info('unsupported');
  if (blockedNames.test(lowerName) || blockedExtensions.has(ext) || blockedMime.test(mime))
    return info('unsafe');
  if (['doc', 'dot', 'xls', 'xlt', 'ppt', 'pot', 'pps'].includes(ext)) return info('officeLegacy');
  if (['docm', 'dotm', 'xlsm', 'xltm', 'pptm', 'potm', 'ppsm', 'xlsb'].includes(ext))
    return info('officeMacro');
  if (['odt', 'ods', 'odp'].includes(ext)) return info('odf');
  if (officeExtensions.has(ext) || officeMime.test(mime)) return info('office');
  if (ext === 'pdf' || mime === 'application/pdf') return info('pdf');

  const image = ownKey(imageMime, ext) ? imageMime[ext] : undefined;
  const media = ownKey(mediaKind, ext) ? mediaKind[ext] : undefined;
  if (!image && !media && !textExtensions.has(ext)) return info('unsupported');
  if (mime && mime !== 'application/octet-stream') {
    const declared = mime
      .replace(/^image\/(?:pjpeg|jpg)$/, 'image/jpeg')
      .replace('audio/x-wav', 'audio/wav')
      .replace('audio/x-m4a', 'audio/mp4')
      .replace('audio/mp3', 'audio/mpeg')
      .replace('application/ogg', 'audio/ogg');
    if (image || media) {
      if (declared !== (image ?? media?.mime)) return info('unrecognized');
    } else if (
      !/^(?:text\/|application\/(?:json|xml|yaml|x-yaml|x-ndjson|sql|markdown|jsonc)$)/.test(mime)
    )
      return info('unrecognized');
  }
  if (image && file.size > PREVIEW_LIMITS.imageBytes) return info('limit');

  let data: Uint8Array;
  try {
    data = new Uint8Array(await file.slice(0, PREVIEW_LIMITS.sniffBytes).arrayBuffer());
  } catch {
    signal?.throwIfAborted();
    return info('read-failed');
  }
  signal?.throwIfAborted();

  if (image) {
    const header = imageReaders[image](data);
    if (!header) return info('unrecognized');
    if (!withinImageBudget(header.width, header.height)) return info('limit');
    return { kind: 'image', mime: image, ...header };
  }
  if (media)
    return matchMedia(data, media.mime) ? { kind: 'media', ...media } : info('unrecognized');

  const encoding = encodingOf(data);
  try {
    const sample = new TextDecoder(encoding, { fatal: true }).decode(data, {
      stream: file.size > data.length,
    });
    if (hasBinaryControls(sample)) return info('unrecognized');
    if (activeText.test(sample)) return info('unsafe');
  } catch {
    return info('unrecognized');
  }
  return { kind: 'text', encoding };
}

export interface PreviewTextChunk {
  text: string;
  bytesRead: number;
  done: boolean;
  truncated: boolean;
}

/** Forward-only text reads: bound bytes, keep character boundaries and never reread earlier blocks. */
export function createPreviewTextReader(
  file: File,
  encoding: PreviewEncoding,
  signal?: AbortSignal,
) {
  const decoder = new TextDecoder(encoding, { fatal: true });
  const end = Math.min(file.size, PREVIEW_LIMITS.textMaxBytes);
  let offset = 0;
  let reading = false;
  let failed = false;

  return {
    async readNext(): Promise<PreviewTextChunk> {
      signal?.throwIfAborted();
      if (reading || failed) throw new TypeError('Preview text reader unavailable');
      const truncated = end < file.size;
      if (offset >= end) return { text: '', bytesRead: offset, done: true, truncated };
      const next = Math.min(end, offset + PREVIEW_LIMITS.textChunkBytes);
      reading = true;
      try {
        const bytes = await file.slice(offset, next).arrayBuffer();
        signal?.throwIfAborted();
        // At the deliberate preview limit, discard just an unfinished trailing sequence.
        const text = decoder.decode(bytes, { stream: next < file.size });
        if (hasBinaryControls(text)) throw new TypeError('Non-text bytes in preview');
        offset = next;
        return {
          text,
          bytesRead: offset,
          done: offset >= end,
          truncated: offset >= end && truncated,
        };
      } catch (error) {
        failed = true;
        throw error;
      } finally {
        reading = false;
      }
    },
  };
}
