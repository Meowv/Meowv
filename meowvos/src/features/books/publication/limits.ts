import type { Entry } from '@zip.js/zip.js';
export function checkArchive(entries: Entry[]) {
  let bytes = 0;
  if (entries.length > 10000) throw new Error('书籍条目过多');
  for (const item of entries) {
    bytes += item.uncompressedSize;
    if (item.encrypted || item.uncompressedSize > 64 * 1024 ** 2 || bytes > 512 * 1024 ** 2)
      throw new Error('书籍加密或解压后过大');
  }
  return entries;
}
