import { excelValue } from './excelFormat';
import { officeImages } from './officeImages';
import type { FileEntry } from '@zip.js/zip.js';

export type OfficeText = { text: string };
export type Paragraph = OfficeText & { tag: 'p' | 'h2' | 'h3' | 'h4' | 'li' };
export type OfficeRow = { index: number; cells: Map<number, OfficeText> };
export type OfficeTable = {
  labels?: string[];
  tag: 'table';
  rows: OfficeRow[];
  columns: number[];
  sparse: boolean;
};
export type OfficePart = {
  kind: 'docx' | 'xlsx' | 'pptx' | 'epub';
  name: string;
  images?: Blob[];
  blocks: (Paragraph | OfficeTable)[];
};
const xmlBudget = 4 * 1024 ** 2;
const outputBudget = 512 * 1024;
const nodes = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS('*', name));
const child = (node: Element, name: string) =>
  Array.from(node.children).find((n) => n.localName === name);
const attr = (node: Element | undefined, name: string) =>
  node && Array.from(node.attributes).find((a) => a.localName === name)?.value;
function runs(node: Element) {
  const out: string[] = [];
  function walk(root: Element) {
    for (const item of root.children) {
      switch (item.localName) {
        case 't':
          out.push(item.textContent ?? '');
          break;
        case 'tab':
          out.push('\t');
          break;
        case 'br':
        case 'cr':
          out.push('\n');
          break;
        case 'p':
        case 'si':
        case 'rPr':
        case 'pPr':
        case 'del':
        case 'drawing':
        case 'object':
        case 'rPh':
        case 'extLst':
          break;
        default:
          walk(item);
      }
    }
  }
  walk(node);
  return out.join('');
}
export function columnLabel(index: number) {
  let result = '';
  while (index > 0) {
    index--;
    result = String.fromCharCode(65 + (index % 26)) + result;
    index = Math.floor(index / 26);
  }
  return result;
}
function columnIndex(label: string) {
  let index = 0;
  for (const letter of label) index = index * 26 + letter.charCodeAt(0) - 64;
  return index;
}
function paragraphTag(node: Element): Paragraph['tag'] {
  const properties = child(node, 'pPr');
  if (!properties) return 'p';
  const style = attr(child(properties, 'pStyle'), 'val') ?? '';
  if (/^(title|标题)$/i.test(style)) return 'h2';
  const match = /^(?:heading|标题)\s*(\d+)$/i.exec(style);
  const level = match ? Number(match[1]) - 1 : Number(attr(child(properties, 'outlineLvl'), 'val'));
  if (level >= 0 && level < 9) return level === 0 ? 'h2' : level === 1 ? 'h3' : 'h4';
  return child(properties, 'numPr') || /^List(Bullet|Number)/i.test(style) ? 'li' : 'p';
}

type PartFile = { entry: FileEntry; name: string };
async function orderedParts(
  entries: Map<string, FileEntry>,
  kind: 'docx' | 'xlsx' | 'pptx',
  load: (entry: FileEntry) => Promise<Document>,
): Promise<PartFile[]> {
  const sheets = kind === 'xlsx';
  const pattern =
    kind === 'docx'
      ? /^word\/document\.xml$/
      : sheets
        ? /^xl\/worksheets\/sheet\d+\.xml$/
        : /^ppt\/slides\/slide\d+\.xml$/;
  const files = Array.from(entries.values()).filter((entry) => pattern.test(entry.filename));
  if (!files.length) throw new Error();
  if (files.length > 100) throw new RangeError();
  const folder = sheets ? 'xl' : 'ppt';
  const main = sheets ? 'workbook.xml' : 'presentation.xml';
  const manifest = entries.get(folder + '/' + main);
  const relations = entries.get(folder + '/_rels/' + main + '.rels');
  if (kind === 'docx') return files.map((entry) => ({ entry, name: '' }));
  if (!manifest || !relations) throw new Error();
  // 关系只作已知部件的索引，绝不请求外部地址或遍历相对路径。
  const targets = new Map<string, FileEntry>();
  for (const rel of nodes(await load(relations), 'Relationship')) {
    const id = rel.getAttribute('Id'),
      path = rel.getAttribute('Target');
    if (!id || !path || !['Internal', null].includes(rel.getAttribute('TargetMode'))) continue;
    const target = path.startsWith('/') ? path.slice(1) : folder + '/' + path;
    const entry = entries.get(target);
    if (entry && pattern.test(target)) {
      if (targets.has(id)) throw new Error();
      targets.set(id, entry);
    }
  }
  const result: PartFile[] = [];
  const used = new Set<FileEntry>();
  const list = nodes(await load(manifest), sheets ? 'sheets' : 'sldIdLst')[0];
  if (!list) throw new Error();
  for (const item of list.children) {
    if (item.localName !== (sheets ? 'sheet' : 'sldId')) continue;
    const id = Array.from(item.attributes).find(
      (a) => a.localName === 'id' && a.namespaceURI,
    )?.value;
    const entry = id && targets.get(id);
    if (!entry || used.has(entry)) continue;
    used.add(entry);
    if (sheets && ['hidden', 'veryHidden'].includes(item.getAttribute('state') ?? '')) continue;
    result.push({ entry, name: sheets ? (item.getAttribute('name') ?? '') : '' });
  }
  if (!result.length) throw new Error();
  return result;
}

export async function readOffice(files: FileEntry[], extension: string, signal: AbortSignal) {
  if (extension !== 'docx' && extension !== 'xlsx' && extension !== 'pptx') throw new Error();
  signal.throwIfAborted();
  const entries = new Map(files.map((entry) => [entry.filename, entry]));
  if (entries.size !== files.length) throw new Error();
  let epoch1904 = false;
  let remaining = xmlBudget;
  async function load(entry: FileEntry) {
    signal.throwIfAborted();
    if (entry.uncompressedSize > Math.max(1024 ** 2, entry.compressedSize * 200))
      throw new RangeError();
    if (entry.encrypted) throw new Error();
    const expected = entry.uncompressedSize;
    if (!Number.isSafeInteger(expected) || expected <= 0) throw new Error();
    if (expected > remaining) throw new RangeError();
    remaining -= expected;
    let bytes = 0;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let xml = '';
    await entry.getData(
      new WritableStream<Uint8Array>({
        write(chunk) {
          signal.throwIfAborted();
          bytes += chunk.byteLength;
          if (bytes > expected) throw new RangeError();
          xml += decoder.decode(chunk, { stream: true });
        },
      }),
      { signal, checkSignature: true, checkOverlappingEntry: true },
    );
    signal.throwIfAborted();
    if (bytes !== expected) throw new Error();
    xml += decoder.decode();
    if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml)) throw new Error();
    // 限制元素数量及嵌套深度，避免体积很小的 XML 构造庞大的节点树。
    if (xml.split('<', 100002).length > 100001) throw new RangeError();
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error();
    function checkDepth(node: Element, depth: number) {
      if (depth > 64) throw new RangeError();
      for (let child = node.firstElementChild; child; child = child.nextElementSibling)
        checkDepth(child, depth + 1);
    }
    checkDepth(doc.documentElement, 1);
    if (entry.filename === 'xl/workbook.xml')
      epoch1904 = ['1', 'true'].includes(
        nodes(doc, 'workbookPr')[0]?.getAttribute('date1904') ?? '',
      );
    return doc;
  }

  const main = {
    docx: ['word/document.xml', 'wordprocessingml.document'],
    pptx: ['ppt/presentation.xml', 'presentationml.presentation'],
    xlsx: ['xl/workbook.xml', 'spreadsheetml.sheet'],
  } as const;
  const [path, type] = main[extension];
  const types = entries.get('[Content_Types].xml');
  const root = entries.get('_rels/.rels');
  if (
    !types ||
    !root ||
    !entries.has(path) ||
    files.some((file) => /vbaProject\.bin$/i.test(file.filename))
  )
    throw new Error();
  const declarations = nodes(await load(types), 'Override').filter(
    (node) => node.getAttribute('PartName') === '/' + path,
  );
  if (
    declarations.length !== 1 ||
    declarations[0].getAttribute('ContentType') !==
      'application/vnd.openxmlformats-officedocument.' + type + '.main+xml'
  )
    throw new Error();
  const links = nodes(await load(root), 'Relationship').filter((node) =>
    node.getAttribute('Type')?.endsWith('/officeDocument'),
  );
  if (
    links.length !== 1 ||
    !['Internal', null].includes(links[0].getAttribute('TargetMode')) ||
    links[0].getAttribute('Target')?.replace(/^\//, '') !== path
  )
    throw new Error();
  const images = officeImages(entries, load, signal);
  const parts = await orderedParts(entries, extension, load);
  const styles = extension === 'xlsx' && entries.get('xl/styles.xml');
  const formats = styles
    ? Array.from(nodes(await load(styles), 'cellXfs')[0]?.children ?? [], (el) =>
        Number(el.getAttribute('numFmtId')),
      )
    : [];
  const strings = extension === 'xlsx' && entries.get('xl/sharedStrings.xml');
  const shared = strings ? nodes(await load(strings), 'si').map(runs) : [];
  const result: OfficePart[] = [];
  let available = outputBudget,
    count = 0;
  function value(text: string): OfficeText {
    available -= text.length;
    if (available < 0 || ++count > 10000) throw new RangeError();
    return { text };
  }
  function table(rows: OfficeRow[]): OfficeTable {
    const columns = Array.from(new Set(rows.flatMap((row) => Array.from(row.cells.keys())))).sort(
      (a, b) => a - b,
    );
    // 稀疏工作表不能用最后一个坐标分配矩阵。
    return {
      tag: 'table',
      rows,
      columns,
      sparse: columns.length > 256 || rows.length * columns.length > 24000,
    };
  }
  function sheet(doc: Document) {
    const rows: OfficeRow[] = [];
    const hidden = (el: Element) => ['1', 'true'].includes(el.getAttribute('hidden') ?? '');
    const hiddenColumns = new Uint8Array(16385);
    let lastColumn = 0;
    for (const col of nodes(doc, 'col')) {
      if (!hidden(col)) continue;
      const min = Number(col.getAttribute('min')),
        max = Number(col.getAttribute('max'));
      if (
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min <= lastColumn ||
        max < min ||
        max > 16384
      )
        throw new Error();
      hiddenColumns.fill(1, min, max + 1);
      lastColumn = max;
    }
    let index = 0;
    for (const row of nodes(doc, 'row')) {
      index = Number(row.getAttribute('r') ?? index + 1);
      if (hidden(row)) continue;
      const cells = new Map<number, OfficeText>();
      let column = 0;
      for (const cell of row.children) {
        if (cell.localName !== 'c') continue;
        const ref = cell.getAttribute('r');
        const match = ref && /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(ref);
        if (ref && !match) throw new Error();
        if (match && !row.hasAttribute('r') && !column) index = Number(match[2]);
        column = match ? columnIndex(match[1]) : column + 1;
        if (column > 16384 || (match && Number(match[2]) !== index) || cells.has(column))
          throw new Error();
        if (hiddenColumns[column]) continue;
        const type = cell.getAttribute('t');
        const cached = child(cell, 'v')?.textContent ?? '';
        const text =
          type === 's' && /^\d+$/.test(cached)
            ? (shared[Number(cached)] ?? '')
            : type === 'inlineStr'
              ? runs(cell)
              : type === 'b' && cached
                ? cached === '1'
                  ? 'TRUE'
                  : 'FALSE'
                : !type || type === 'n'
                  ? excelValue(cached, formats[Number(cell.getAttribute('s'))] ?? 0, epoch1904)
                  : cached;
        if (text) cells.set(column, value(text));
      }
      if (!Number.isInteger(index) || index < 1 || index > 1048576) throw new Error();
      if (cells.size) rows.push({ index, cells });
    }
    return table(rows);
  }
  for (const { entry, name } of parts) {
    const doc = await load(entry);
    const blocks: OfficePart['blocks'] = [];
    if (extension === 'xlsx') {
      const grid = sheet(doc);
      if (grid.rows.length) blocks.push(grid);
    } else {
      function walk(node: Element, slideTitle = false) {
        if (extension === 'pptx' && node.localName === 'sp') {
          const props = child(node, 'nvSpPr');
          const type = props && nodes(props, 'ph')[0]?.getAttribute('type');
          slideTitle = type === 'title' || type === 'ctrTitle';
        }
        if (node.localName === 'tbl') {
          const rows: OfficeRow[] = [];
          for (const tr of node.children) {
            if (tr.localName !== 'tr') continue;
            const cells = new Map<number, OfficeText>();
            for (const tc of tr.children) {
              if (tc.localName !== 'tc') continue;
              cells.set(cells.size + 1, value(nodes(tc, 'p').map(runs).join('\n')));
            }
            if (cells.size) rows.push({ index: rows.length + 1, cells });
          }
          if (rows.length) blocks.push(table(rows));
          return;
        }
        if (node.localName === 'p') {
          const text = runs(node);
          if (text.trim())
            blocks.push({ tag: slideTitle ? 'h2' : paragraphTag(node), ...value(text) });
          return;
        }
        if (['del', 'object', 'extLst', 'Fallback', 'pic', 'drawing'].includes(node.localName))
          return;
        for (const item of node.children) walk(item, slideTitle);
      }
      walk(doc.documentElement);
    }
    const pictures = extension === 'xlsx' ? [] : await images(entry.filename, doc);
    result.push({
      kind: extension,
      name,
      blocks,
      ...(pictures.length ? { images: pictures } : {}),
    });
  }
  if (!result.some((part) => part.blocks.length || part.images?.length)) throw new Error();
  return result;
}
