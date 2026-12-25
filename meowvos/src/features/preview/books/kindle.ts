import { initKf8File, initMobiFile } from '@lingo-reader/mobi-parser';
import type { OfficePart, Paragraph } from '../office/office';

// Worker 内仅生成文字段落，不创建 HTML 文档或加载书内引用的资源。
export function kindleParagraphs(html: string): Paragraph[] {
  const text = html
    .replace(/<(script|style|head|iframe|object|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(?:p|br|div|li|h[1-6]|section|tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]{0,4096}>/g, '')
    .replace(/&(lt|gt|amp|apos|quot|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi, (_, key: string) => {
      const entities: Record<string, string> = {
        lt: '<',
        gt: '>',
        amp: '&',
        apos: "'",
        quot: '"',
        nbsp: ' ',
      };
      const id = key.toLowerCase();
      if (id[0] !== '#') return entities[id];
      const n = id.startsWith('#x') ? parseInt(id.slice(2), 16) : Number(id.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '�';
    });
  return text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((text) => ({ tag: 'p', text }));
}
export async function readKindle(data: Uint8Array, format: 'mobi' | 'azw3') {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = v.getUint16(76),
    start = v.getUint32(78);
  if (
    count < 2 ||
    count > 4096 ||
    start < 78 + 8 * count ||
    start + 40 > data.length ||
    v.getUint32(start + 16) !== 0x4d4f4249
  )
    throw new Error();
  if (v.getUint16(start + 12) !== 0 || ![1, 2].includes(v.getUint16(start))) throw new Error();
  const records = v.getUint16(start + 8);
  if (records >= count || v.getUint32(start + 4) > 4 * 1024 ** 2 || records > 1024)
    throw new RangeError();
  const offsets = [start];
  for (let i = 1; i <= count; i++) {
    const prev = offsets[i - 1];
    const pos = i === count ? data.length : v.getUint32(78 + 8 * i);
    if (pos < prev || pos > data.length || (i <= records + 1 && pos - prev > 65536))
      throw new RangeError();
    offsets.push(pos);
  }
  const kf8 = v.getUint32(start + 36) >= 8;
  if (format === 'azw3' && !kf8) throw new Error();
  // 在解析库按文件中的计数分配流表和索引前，先对照实际记录长度。
  for (let i = records + 1; i < count; i++) {
    const offset = offsets[i],
      size = offsets[i + 1] - offset;
    if (size < 12) continue;
    const magic = v.getUint32(offset);
    if (magic === 0x46445354) {
      const entries = v.getUint32(offset + 8);
      if (entries > 4096 || 12 + entries * 8 > size) throw new RangeError();
    }
    if (magic === 0x494e4458) {
      const header = v.getUint32(offset + 4);
      if (size < 56 || header > size || v.getUint32(offset + 24) > 16384) throw new RangeError();
      if (header + 12 <= size && v.getUint32(offset + header) === 0x54414758) {
        const length = v.getUint32(offset + header + 4);
        if (length > 4096 || header + length > size) throw new RangeError();
      }
    }
  }
  const book = kf8 ? await initKf8File(data) : await initMobiFile(data);
  try {
    const parts: OfficePart[] = [];
    let left = 2 * 1024 ** 2,
      lines = 10000;
    for (const chapter of book.getSpine()) {
      const content = 'text' in chapter ? chapter.text : book.loadChapter(chapter.id)?.html;
      if (!content) continue;
      left -= content.length;
      if (left < 0 || parts.length >= 150) throw new RangeError();
      const blocks = kindleParagraphs(content);
      lines -= blocks.length;
      if (lines < 0) throw new RangeError();
      if (blocks.length) parts.push({ kind: 'epub', name: blocks[0].text.slice(0, 60), blocks });
    }
    return parts;
  } finally {
    book.destroy();
  }
}
