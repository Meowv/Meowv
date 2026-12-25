import {
  SQLITE_EXTENSIONS,
  isPacked,
  legacyTypes,
  packedTypes,
  type LegacyFormat,
} from '@/domain/fileFormats';
import { ascii, prefix } from '../raster';
import type { PreviewInspection } from './index';

export async function inspectSpecial(
  file: File,
  ext: string,
  mime: string,
  signal?: AbortSignal,
): Promise<PreviewInspection | undefined> {
  const id = SQLITE_EXTENSIONS.some((x) => x === ext) ? 'sqlite' : ext;
  if (!isPacked(id) && !Object.hasOwn(legacyTypes, id)) return;
  const invalid = { kind: 'info', reason: 'unrecognized' } as const;
  const types = isPacked(id) ? packedTypes[id] : legacyTypes[id as LegacyFormat];
  if (mime && mime !== 'application/octet-stream' && !types.includes(mime)) return invalid;
  if (file.size > (isPacked(id) || id === 'sqlite' ? 64 : 32) * 1024 ** 2)
    return { kind: 'info', reason: 'limit' };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  } catch {
    signal?.throwIfAborted();
    return { kind: 'info', reason: 'read-failed' };
  }
  signal?.throwIfAborted();
  if (isPacked(id)) {
    const ok =
      id === 'tar'
        ? bytes.length === 512 && ascii(bytes, 257, 5) === 'ustar'
        : id === '7z'
          ? bytes.length >= 32 && prefix(bytes, [55, 122, 188, 175, 39, 28])
          : id === 'rar'
            ? prefix(bytes, [82, 97, 114, 33, 26, 7, 0]) ||
              prefix(bytes, [82, 97, 114, 33, 26, 7, 1, 0])
            : bytes.length >= 18 && prefix(bytes, [31, 139, 8]) && !(bytes[3] & 224);
    return ok ? { kind: 'archive', formatId: id } : invalid;
  }
  if (id === 'sqlite') {
    if (bytes.length < 512 || ascii(bytes, 0, 16) !== 'SQLite format 3\0') return invalid;
    const n = bytes[16] * 256 + bytes[17],
      page = n === 1 ? 65536 : n;
    if (page < 512 || page & (page - 1) || file.size % page) return invalid;
  } else if (id === 'mobi' || id === 'azw3') {
    if (bytes.length < 86 || ascii(bytes, 60, 8) !== 'BOOKMOBI') return invalid;
  } else if (file.size < 512 || !prefix(bytes, [208, 207, 17, 224, 161, 177, 26, 225]))
    return { kind: 'info', reason: 'officeLegacy' };
  return { kind: 'special', formatId: id as LegacyFormat };
}
