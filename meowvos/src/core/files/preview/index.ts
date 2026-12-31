import { inspectSpecial } from './special';
import { psdHeader } from './psd';
import { svgHeader } from './svg';
import { tiffHeader } from './tiff';
import { bitmapHeader, iconFrame } from './windowsImages';
import {
  RASTER_LIMITS,
  ascii,
  prefix,
  brands,
  rasterHeader,
  withinImageBudget,
  type ImageHeader,
} from '../raster';
export { displaySize, playableGif } from '../raster';
import {
  imageMime,
  previewNames,
  textMimeAliases,
  mediaKind,
  sourceExtensions,
  markupSourceExtensions,
  textExtensions,
  documentTypes,
  type ArchiveFormat,
  type LegacyFormat,
} from '@/domain/fileFormats';
import { encodingOf, type TextEncoding } from '../text';
import { jpegPhotoInfo, type PhotoInfo } from './exif';
export type { PhotoInfo };
export type PreviewEncoding = TextEncoding | 'gb18030' | 'big5' | 'shift_jis';
export const PREVIEW_LIMITS = {
  ...RASTER_LIMITS,
  fontBytes: 32 * 1024 ** 2,
  documentBytes: 128 * 1024 ** 2,
  sniffBytes: 64 * 1024,
  textChunkBytes: 256 * 1024,
  textMaxBytes: 8 * 1024 * 1024,
} as const;

export type PreviewInfoReason =
  | 'unsupported'
  | 'unsafe'
  | 'office'
  | 'officeLegacy'
  | 'officeMacro'
  | 'unrecognized'
  | 'limit'
  | 'read-failed';
export type PreviewInspection =
  | ({
      kind: 'image';
      mime: string;
      photo?: PhotoInfo;
      frame?: { offset: number; length: number };
    } & ImageHeader)
  | { kind: 'media'; mime: string; media: 'audio' | 'video' }
  | { kind: 'font' }
  | { kind: 'pdf' }
  | { kind: 'special'; formatId: LegacyFormat }
  | { kind: 'archive'; formatId: ArchiveFormat }
  | { kind: 'text'; encoding: PreviewEncoding }
  | { kind: 'info'; reason: PreviewInfoReason };

const officeExtensions = new Set([
  'dotx',
  'xltx',
  'potx',
  'ppsx',
  'rtf',
  'pages',
  'numbers',
  'keynote',
]);

const blockedExtensions = new Set([
  'svgz',
  'mhtml',
  'mht',
  'hta',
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

// 只对源码查看或静态图片预览的后缀放行对应的主动内容类型，其余仍按 unsafe 处理。
function activeSource(ext: string, mime: string) {
  if (sourceExtensions.has(ext))
    return /^(?:text\/(?:javascript|ecmascript|x-shellscript)|application\/(?:javascript|ecmascript|x-sh))$/.test(
      mime,
    );
  if (markupSourceExtensions.has(ext)) return /^(?:text\/html|application\/xhtml\+xml)$/.test(mime);
  return ext === 'svg' && mime === 'image/svg+xml';
}

function ownKey<T extends object>(table: T, key: string): key is keyof T & string {
  return Object.prototype.hasOwnProperty.call(table, key);
}

function matchMedia(data: Uint8Array, mime: string, size: number) {
  if (mime === 'video/quicktime') return brands(data)[0] === 'qt  ';
  if (mime === 'audio/flac') {
    if (
      data.length < 42 ||
      ascii(data, 0, 4) !== 'fLaC' ||
      (data[4]! & 127) !== 0 ||
      !prefix(data, [0, 0, 34], 5)
    )
      return false;
    const header = new DataView(data.buffer, data.byteOffset, data.length);
    const min = header.getUint16(8),
      max = header.getUint16(10);
    return min >= 16 && max >= min && header.getUint32(18) >>> 12 > 0 && size > 42;
  }
  if (mime === 'audio/aac') {
    if (
      data.length < 7 ||
      data[0] !== 255 ||
      (data[1]! & 246) !== 240 ||
      ((data[2]! >> 2) & 15) > 12
    )
      return false;
    const length = ((data[3]! & 3) << 11) | (data[4]! << 3) | (data[5]! >> 5);
    return (
      length > (data[1]! & 1 ? 7 : 9) &&
      length <= size &&
      (length === size || (data[length] === 255 && (data[length + 1]! & 246) === 240))
    );
  }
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

function hasBinaryControls(text: string) {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code <= 8 || code === 11 || (code >= 14 && code <= 31) || code === 127) return true;
  }
  return false;
}
const activeScript = /^\s*(?:#!|-----BEGIN [^-\r\n]*PRIVATE KEY-----)/i;
const activeMarkup =
  /^\s*(?:<\?xml[^>]*>\s*)?(?:<!doctype\s+(?:html|svg)\b|<(?:html|svg|script|iframe|object|embed)\b)/i;

function info(reason: PreviewInfoReason): PreviewInspection {
  return { kind: 'info', reason };
}

const fontTypes = {
  ttf: ['font/ttf', 'application/x-font-ttf', 'application/x-font-truetype'],
  otf: ['font/otf', 'application/x-font-opentype', 'application/vnd.ms-opentype'],
  woff: ['font/woff', 'application/font-woff', 'application/x-font-woff'],
  woff2: ['font/woff2', 'application/font-woff2'],
};
async function inspectFont(
  file: File,
  ext: keyof typeof fontTypes,
  mime: string,
  signal?: AbortSignal,
): Promise<PreviewInspection> {
  if (file.size > PREVIEW_LIMITS.fontBytes) return info('limit');
  if (mime && mime !== 'application/octet-stream' && !fontTypes[ext].includes(mime))
    return info('unrecognized');
  try {
    const head = new DataView(await file.slice(0, 48).arrayBuffer());
    signal?.throwIfAborted();
    const packed = ext === 'woff' || ext === 'woff2';
    const header = ext === 'woff2' ? 48 : packed ? 44 : 12;
    if (head.byteLength < header) return info('unrecognized');
    const magic = { ttf: 0x00010000, otf: 0x4f54544f, woff: 0x774f4646, woff2: 0x774f4632 };
    const count = head.getUint16(packed ? 12 : 4);
    if (
      head.getUint32(0) !== magic[ext] ||
      !count ||
      count > 4095 ||
      file.size < header + count * (ext === 'woff2' ? 2 : packed ? 20 : 16)
    )
      return info('unrecognized');
    if (packed) {
      if (
        head.getUint32(8) !== file.size ||
        head.getUint16(14) !== 0 ||
        ![magic.ttf, magic.otf].includes(head.getUint32(4))
      )
        return info('unrecognized');
      const expanded = head.getUint32(16);
      if (expanded > PREVIEW_LIMITS.fontBytes) return info('limit');
      if (expanded < 12 + count * 16) return info('unrecognized');
    }
    return { kind: 'font' };
  } catch {
    signal?.throwIfAborted();
    return info('read-failed');
  }
}

export async function inspectPreview(file: File, signal?: AbortSignal): Promise<PreviewInspection> {
  signal?.throwIfAborted();
  const lowerName = file.name.toLowerCase();
  const lastDot = lowerName.lastIndexOf('.');
  const ext = lastDot < 0 ? '' : lowerName.slice(lastDot + 1);
  const mime = file.type.toLowerCase().split(';')[0]!.trim();
  if (lowerName.endsWith('.floorplan.json')) return info('unsupported');
  if (
    blockedNames.test(lowerName) ||
    blockedExtensions.has(ext) ||
    (blockedMime.test(mime) && !activeSource(ext, mime))
  )
    return info('unsafe');
  const special = await inspectSpecial(file, ext, mime, signal);
  if (special) return special;
  if (['dot', 'xlt', 'pot', 'pps'].includes(ext)) return info('officeLegacy');
  if (['docm', 'dotm', 'xlsm', 'xltm', 'pptm', 'potm', 'ppsm', 'xlsb'].includes(ext))
    return info('officeMacro');
  if (ownKey(fontTypes, ext)) return inspectFont(file, ext, mime, signal);
  if (ext === 'pdf') {
    if (file.size > PREVIEW_LIMITS.documentBytes) return info('limit');
    if (mime && !['application/pdf', 'application/octet-stream'].includes(mime))
      return info('unrecognized');
    try {
      const [head, tail] = await Promise.all([file.slice(0, 10).text(), file.slice(-1024).text()]);
      signal?.throwIfAborted();
      if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(head) || !/%%EOF\s*$/.test(tail))
        return info('unrecognized');
      return { kind: 'pdf' };
    } catch {
      signal?.throwIfAborted();
      return info('read-failed');
    }
  }
  if (ownKey(documentTypes, ext)) {
    if (file.size > PREVIEW_LIMITS.documentBytes) return info('limit');
    if (mime && mime !== 'application/octet-stream' && !documentTypes[ext]!.includes(mime))
      return info('unrecognized');
    let head: Uint8Array;
    try {
      head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    } catch {
      signal?.throwIfAborted();
      return info('read-failed');
    }
    signal?.throwIfAborted();
    if (!prefix(head, [80, 75, 3, 4]) && !(ext === 'zip' && prefix(head, [80, 75, 5, 6])))
      return info('unrecognized');
    return { kind: 'archive', formatId: ext };
  }

  const alias = Object.hasOwn(textMimeAliases, ext) && textMimeAliases[ext] === mime;
  if (officeExtensions.has(ext) || (!alias && officeMime.test(mime))) return info('office');
  const image = ownKey(imageMime, ext) ? imageMime[ext] : undefined;
  const media = ownKey(mediaKind, ext) ? mediaKind[ext] : undefined;
  if (!image && !media && !textExtensions.has(ext) && !previewNames.has(lowerName))
    return info('unsupported');
  if (!alias && mime && mime !== 'application/octet-stream') {
    const declared = mime
      .replace(/^image\/(?:pjpeg|jpg)$/, 'image/jpeg')
      .replace(
        /^(?:image\/(?:psd|x-photoshop)|application\/photoshop)$/,
        'image/vnd.adobe.photoshop',
      )
      .replace(/^image\/vnd\.microsoft\.icon$/, 'image/x-icon')
      .replace(/^image\/x-ms-bmp$/, 'image/bmp')
      .replace(/^audio\/x-flac$/, 'audio/flac')
      .replace(/^audio\/x-aac$/, 'audio/aac')
      .replace(/^video\/x-m4v$/, 'video/mp4')
      .replace('audio/x-wav', 'audio/wav')
      .replace('audio/x-m4a', 'audio/mp4')
      .replace('audio/mp3', 'audio/mpeg')
      .replace('application/ogg', 'audio/ogg');
    if (image || media) {
      const heifAlias =
        (image === 'image/heic' || image === 'image/heif') &&
        ['image/heic', 'image/heif'].includes(declared);
      if (!heifAlias && declared !== (image ?? media?.mime)) return info('unrecognized');
    } else if (
      !/^(?:text\/|application\/(?:javascript|ecmascript|x-sh|typescript|json|xml|yaml|x-yaml|x-ndjson|sql|markdown|jsonc|xhtml\+xml|xslt\+xml)$)/.test(
        mime,
      )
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
    if (image === 'image/x-icon') {
      try {
        const frame = await iconFrame(data, file, signal);
        if (!frame) return info('unrecognized');
        return {
          kind: 'image',
          mime: 'image/png',
          width: frame.width,
          height: frame.height,
          animated: false,
          frame,
        };
      } catch {
        signal?.throwIfAborted();
        return info('read-failed');
      }
    }
    if (image === 'image/tiff') {
      try {
        const header = await tiffHeader(file, data, signal);
        if (!header) return info('unrecognized');
        if (!withinImageBudget(header.width, header.height)) return info('limit');
        return { kind: 'image', mime: image, ...header };
      } catch {
        signal?.throwIfAborted();
        return info('read-failed');
      }
    }
    if (image === 'image/svg+xml') {
      const header = svgHeader(data);
      if (!header) return info('unrecognized');
      if (!withinImageBudget(header.width, header.height)) return info('limit');
      return { kind: 'image', mime: image, ...header };
    }
    const header =
      image === 'image/vnd.adobe.photoshop'
        ? psdHeader(data)
        : image === 'image/bmp'
          ? bitmapHeader(data, file.size)
          : rasterHeader(image, data);
    if (!header) return info('unrecognized');
    if (!withinImageBudget(header.width, header.height)) return info('limit');
    const photo = image === 'image/jpeg' ? jpegPhotoInfo(data) : undefined;
    return { kind: 'image', mime: image, ...header, ...(photo ? { photo } : {}) };
  }
  if (media)
    return matchMedia(data, media.mime, file.size)
      ? { kind: 'media', ...media }
      : info('unrecognized');

  // MPEG-TS 同步字节可能与纯文本重合，冲突时只展示信息。
  if (
    ext === 'ts' &&
    [0, 4].some(
      (start) =>
        data[start] === 0x47 && [188, 192, 204].some((stride) => data[start + stride] === 0x47),
    )
  )
    return info('unrecognized');
  const encoding = encodingOf(data);
  for (const candidate of encoding === 'utf-8' ? ([encoding, 'gb18030'] as const) : [encoding]) {
    try {
      const sample = new TextDecoder(candidate, { fatal: true }).decode(data, {
        stream: file.size > data.length,
      });
      if (hasBinaryControls(sample)) return info('unrecognized');
      if (
        (activeScript.test(sample) &&
          !(sourceExtensions.has(ext) && sample.trimStart().startsWith('#!'))) ||
        (activeMarkup.test(sample) && !markupSourceExtensions.has(ext))
      )
        return info('unsafe');
      if (alias && ext === 'csv' && !sample.includes(',') && !sample.includes(';'))
        return info('unrecognized');
      return { kind: 'text', encoding: candidate };
    } catch {
      continue;
    }
  }
  return info('unrecognized');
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
