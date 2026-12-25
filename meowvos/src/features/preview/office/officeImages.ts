import type { FileEntry } from '@zip.js/zip.js';
import { rasterHeader, RASTER_LIMITS as PREVIEW_LIMITS } from '@/core/files/raster';
import { extractFile } from '../archive/archive';

export function officeImages(
  entries: Map<string, FileEntry>,
  load: (entry: FileEntry) => Promise<Document>,
  signal: AbortSignal,
) {
  let bytes = 16 * 1024 ** 2,
    pixels = PREVIEW_LIMITS.displayMaxPixels,
    count = 16;
  const seen = new Set<string>();
  return async (part: string, doc: Document) => {
    const pictures: Blob[] = [];
    const ids = new Set(
      Array.from(
        doc.getElementsByTagNameNS('*', 'blip'),
        (node) => Array.from(node.attributes).find((a) => a.localName === 'embed')?.value,
      ),
    );
    if (!ids.size) return pictures;
    const rel = entries.get(part.replace(/([^/]+)$/, '_rels/$1.rels'));
    if (!rel) return pictures;
    const folder = part.split('/')[0];
    for (const item of (await load(rel)).getElementsByTagNameNS('*', 'Relationship')) {
      if (!count) break;
      const id = item.getAttribute('Id');
      if (
        !id ||
        !ids.has(id) ||
        !item.getAttribute('Type')?.endsWith('/image') ||
        !['Internal', null].includes(item.getAttribute('TargetMode'))
      )
        continue;
      const target = item.getAttribute('Target') ?? '';
      const prefix = folder === 'ppt' ? '../media/' : 'media/';
      const base = '/' + folder + '/media/';
      const name = target.startsWith(base)
        ? target.slice(base.length)
        : target.startsWith(prefix)
          ? target.slice(prefix.length)
          : '';
      if (!/^[\w.-]+\.(png|jpe?g)$/i.test(name)) continue;
      const path = base.slice(1) + name;
      const entry = entries.get(path);
      if (!entry || seen.has(path) || entry.uncompressedSize > bytes || entry.uncompressedSize <= 0)
        continue;
      seen.add(path);
      count--;
      bytes -= entry.uncompressedSize;
      const file = await extractFile(entry, signal);
      const mime = /\.png$/i.test(name) ? 'image/png' : 'image/jpeg';
      const header = rasterHeader(
        mime,
        new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer()),
      );
      signal.throwIfAborted();
      if (
        !header ||
        header.animated ||
        !header.width ||
        !header.height ||
        Math.max(header.width, header.height) > PREVIEW_LIMITS.displayMaxSide ||
        header.width * header.height > pixels
      )
        continue;
      pixels -= header.width * header.height;
      pictures.push(file.slice(0, file.size, mime));
    }
    return pictures;
  };
}
