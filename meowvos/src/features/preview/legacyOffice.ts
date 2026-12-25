import { read, type CFB$Container } from 'cfb';
import type { OfficePart, OfficeTable, Paragraph } from './office';

const utf16 = new TextDecoder('utf-16le');
const western = new TextDecoder('windows-1252');
function stream(container: CFB$Container, name: string) {
  const index = container.FullPaths.findIndex(
    (path) => path.split('/').length === 2 && path.endsWith('/' + name),
  );
  const file = container.FileIndex[index];
  if (!file || file.type !== 2 || !file.content?.length || file.size !== file.content.length)
    throw new Error();
  return Uint8Array.from(file.content);
}
function binary(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  return {
    u16: (n: number) => v.getUint16(n, true),
    u32: (n: number) => v.getUint32(n, true),
    slice: (offset: number, len: number) => {
      if (offset < 0 || len < 0 || offset + len > bytes.length) throw new Error();
      return bytes.subarray(offset, offset + len);
    },
  };
}
function paragraphs(text: string): Paragraph[] {
  if (text.length > 1024 ** 2) throw new RangeError();
  const lines = text.replaceAll('\x07', '\n').split(/[\r\n\v\f]+/, 10001);
  if (lines.length > 10000) throw new RangeError();
  return lines
    .map((s) => s.trim())
    .filter(Boolean)
    .map((text) => ({ tag: 'p', text }));
}
function word(container: CFB$Container): OfficePart[] {
  const doc = binary(stream(container, 'WordDocument'));
  const flags = doc.u16(10);
  if (doc.u16(0) !== 0xa5ec || doc.u16(2) < 0xc1 || flags & 0x8100) throw new Error();
  const table = binary(stream(container, flags & 512 ? '1Table' : '0Table'));
  const length = doc.u32(76);
  if (length > 1024 ** 2) throw new RangeError();
  // FIB 中的 fcClx / lcbClx 定位主文档字符片段，排除批注及页眉等其他子文档。
  const clx = table.slice(doc.u32(418), doc.u32(422));
  const index = binary(clx);
  let pos = 0;
  while (clx[pos] === 1) pos += 3 + index.u16(pos + 1);
  if (clx[pos] !== 2) throw new Error();
  const size = index.u32(pos + 1),
    pieces = (size - 4) / 12;
  if (!Number.isInteger(pieces) || pieces < 1 || pieces > 32768) throw new RangeError();
  const list = binary(index.slice(pos + 5, size));
  let result = '';
  for (let i = 0; i < pieces && result.length < length; i++) {
    const start = list.u32(i * 4),
      end = Math.min(length, list.u32(i * 4 + 4));
    if (start !== result.length || end < start) throw new Error();
    const fc = list.u32((pieces + 1) * 4 + i * 8 + 2),
      compressed = !!(fc & 0x40000000);
    const offset = (fc & 0x3fffffff) / (compressed ? 2 : 1);
    if (!Number.isInteger(offset)) throw new Error();
    result += (compressed ? western : utf16).decode(
      doc.slice(offset, (end - start) * (compressed ? 1 : 2)),
    );
  }
  if (result.length !== length) throw new Error();
  // Word 域用 0x13、0x14、0x15 标记开始、结果和结束。只显示缓存的结果。
  const fields: boolean[] = [];
  let hidden = 0,
    visible = '';
  for (const char of result) {
    if (char === '\x13') {
      fields.push(true);
      hidden++;
    } else if (char === '\x14') {
      if (fields.at(-1)) {
        fields[fields.length - 1] = false;
        hidden--;
      }
    } else if (char === '\x15') {
      if (fields.pop()) hidden--;
    } else if (!hidden) visible += char;
  }
  return [{ kind: 'docx', name: '', blocks: paragraphs(visible) }];
}

function slides(container: CFB$Container) {
  const data = stream(container, 'PowerPoint Document');
  const current = binary(stream(container, 'Current User'));
  if (current.u32(12) !== 0xe391c05f) throw new Error();
  const doc = binary(data);
  const parts: OfficePart[] = [];
  let text = '',
    total = 0,
    records = 0,
    edits = 0,
    documents = 0;
  function flush() {
    if (text.trim()) parts.push({ kind: 'pptx', name: '', blocks: paragraphs(text) });
    text = '';
    if (parts.length > 150) throw new RangeError();
  }
  function walk(start: number, end: number, depth: number, inside: boolean) {
    if (depth > 32) throw new RangeError();
    for (let pos = start; pos < end;) {
      const flags = doc.u16(pos),
        tag = doc.u16(pos + 2),
        len = doc.u32(pos + 4);
      pos += 8;
      if (pos + len > end || ++records > 100000) throw new Error();
      // 增量保存可能保留已删除的幻灯片。简化预览不合并历史版本。
      if (tag === 0x2f14 || (tag === 4085 && ++edits > 1) || (tag === 1000 && ++documents > 1))
        throw new Error();
      if (tag === 1006 || tag === 1011) flush();
      if ((flags & 15) === 15) {
        if (tag !== 1008 && tag !== 1016)
          walk(
            pos,
            pos + len,
            depth + 1,
            inside || tag === 1006 || (tag === 4080 && flags >> 4 === 0),
          );
      } else if (inside && (tag === 4000 || tag === 4008)) {
        total += len;
        if (total > 1024 ** 2) throw new RangeError();
        text += (tag === 4000 ? utf16 : western).decode(doc.slice(pos, len)) + '\n';
      }
      pos += len;
    }
  }
  walk(0, data.length, 0, false);
  flush();
  return parts;
}

function rkValue(rk: number) {
  const temp = new DataView(new ArrayBuffer(8));
  temp.setUint32(0, rk & ~3);
  return String((rk & 2 ? rk >> 2 : temp.getFloat64(0)) / (rk & 1 ? 100 : 1));
}
function workbook(container: CFB$Container) {
  const data = stream(container, 'Workbook');
  const book = binary(data);
  if (book.u16(0) !== 0x0809 || book.u16(4) !== 0x0600) throw new Error();
  const sheets: { name: string; offset: number }[] = [],
    strings: string[] = [];
  let records = 0,
    cells = 0,
    chars = 0;
  function* scan(pos: number) {
    while (pos < data.length) {
      if (++records > 150000) throw new RangeError();
      const tag = book.u16(pos),
        length = book.u16(pos + 2);
      const record = book.slice(pos + 4, length);
      if (tag === 0x002f || tag === 0x00d3) throw new Error();
      if (tag === 10) return;
      yield { tag, record, ...binary(record) };
      pos += length + 4;
    }
    throw new Error();
  }
  for (const r of scan(0)) {
    if (r.tag === 0x85) {
      if (r.record[5] === 1) throw new Error();
      if (r.record[4] || r.record[5]) continue;
      const wide = r.record[7] & 1;
      sheets.push({
        offset: r.u32(0),
        name: (wide ? utf16 : western).decode(r.slice(8, r.record[6] * (wide + 1))),
      });
      if (sheets.length > 64) throw new RangeError();
    }
    if (r.tag === 0xfc) {
      let pos = 8;
      const count = r.u32(4);
      if (count > 50000) throw new RangeError();
      for (let i = 0; i < count && pos + 3 <= r.record.length; i++) {
        const length = r.u16(pos),
          flags = r.record[pos + 2];
        pos += 3;
        const formats = flags & 8 ? r.u16(pos) : 0;
        if (flags & 8) pos += 2;
        const extra = flags & 4 ? r.u32(pos) : 0;
        if (flags & 4) pos += 4;
        const bytes = length * ((flags & 1) + 1);
        if (pos + bytes > r.record.length) break;
        strings.push((flags & 1 ? utf16 : western).decode(r.slice(pos, bytes)));
        pos += bytes + formats * 4 + extra;
      }
    }
  }
  const result: OfficePart[] = [];
  for (const sheet of sheets) {
    const rows = new Map<number, Map<number, { text: string }>>(),
      columns = new Set<number>();
    const hidden = new Set<number>();
    for (const r of scan(sheet.offset)) {
      if (r.tag === 0x208 && r.u16(12) & 32) hidden.add(r.u16(0) + 1);
      let text: string | undefined;
      if (r.tag === 0xfd) text = strings[r.u32(6)];
      if (r.tag === 0x203)
        text = String(
          new DataView(r.record.buffer, r.record.byteOffset, r.record.length).getFloat64(6, true),
        );
      if (r.tag === 0x205 && !r.record[7]) text = r.record[6] ? 'TRUE' : 'FALSE';
      if (r.tag === 0x27e) text = rkValue(r.u32(6));
      if (!text && r.tag !== 0xbd) continue;
      const row = r.u16(0) + 1,
        first = r.u16(2) + 1;
      const last = r.tag === 0xbd ? r.u16(r.record.length - 2) + 1 : first;
      if (r.tag === 0xbd && (last < first || r.record.length !== 6 + (last - first + 1) * 6))
        throw new Error();
      for (let col = first; col <= last; col++) {
        const value = text ?? rkValue(r.u32(6 + (col - first) * 6));
        if (col > 256 || ++cells > 10000 || (chars += value.length) > 524288)
          throw new RangeError();
        if (!rows.has(row)) rows.set(row, new Map());
        rows.get(row)!.set(col, { text: value });
        columns.add(col);
      }
    }
    const grid: OfficeTable = {
      tag: 'table',
      columns: [...columns].sort((a, b) => a - b),
      rows: [...rows]
        .filter(([index]) => !hidden.has(index))
        .map(([index, cells]) => ({ index, cells })),
      sparse: columns.size * rows.size > 24000,
    };
    if (grid.rows.length) result.push({ kind: 'xlsx', name: sheet.name, blocks: [grid] });
  }
  return result;
}

export function readLegacy(data: Uint8Array, format: 'doc' | 'xls' | 'ppt') {
  const container = read(data, { type: 'array' });
  if (
    container.FullPaths.length > 2048 ||
    container.FullPaths.some((path) =>
      /(?:^|\/)(?:VBA|Macros|_VBA_PROJECT_CUR|EncryptedPackage|EncryptionInfo|PowerPoint Document Encrypted)(?:\/|$)/i.test(
        path,
      ),
    )
  )
    throw new Error();
  const parts =
    format === 'doc' ? word(container) : format === 'ppt' ? slides(container) : workbook(container);
  if (!parts.some((p) => p.blocks.length)) throw new Error();
  return parts;
}
