import type { FileEntry } from '@zip.js/zip.js';
import { publicationMime } from '@/domain/fileFormats';
import { RASTER_LIMITS, rasterHeader } from '@/core/files/raster';
import { blockedReason, extractFile } from '../archive/archive';
import type { OfficePart, OfficeRow, OfficeTable, Paragraph } from '../office/office';

const elements = (node: Document | Element, tag: string) =>
  Array.from(node.getElementsByTagNameNS('*', tag));
const attr = (node: Element, name: string) =>
  Array.from(node.attributes).find((a) => a.localName === name)?.value ?? '';

// 仅在包内解析路径，禁止 URL、反斜线和越过包根目录的引用。
function localPath(base: string, href: string) {
  let path: string;
  try {
    path = decodeURIComponent(href.split('#')[0]!);
  } catch {
    return;
  }
  if (!path || path.startsWith('/') || /[:?\\]/.test(path)) return;
  const parts = base.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.pop()) return;
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function packageReader(files: FileEntry[], signal: AbortSignal) {
  const entries = new Map(files.map((f) => [f.filename, f]));
  if (entries.size !== files.length) throw new Error();
  let bytes = 8 * 1024 ** 2,
    nodes = 80000,
    images = 16,
    mediaBytes = 16 * 1024 ** 2,
    pixels = RASTER_LIMITS.displayMaxPixels;
  const end = Date.now() + 15000;
  function check() {
    signal.throwIfAborted();
    if (Date.now() > end) throw new RangeError();
  }
  async function text(path: string) {
    check();
    const entry = entries.get(path);
    if (!entry || blockedReason(entry)) throw new Error();
    bytes -= entry.uncompressedSize;
    if (bytes < 0) throw new RangeError();
    const file = await extractFile(entry, signal);
    const result = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    check();
    return result;
  }
  async function xml(path: string) {
    const source = (await text(path)).replace(/^(?:<\?xml\s[^>]*\?>)?\s*<!doctype html\s*>/i, '');
    if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source)) throw new Error();
    nodes -= source.split('<', nodes + 2).length - 1;
    if (nodes < 0) throw new RangeError();
    const doc = new DOMParser().parseFromString(source, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error();
    function depth(node: Element, n: number) {
      if (n > 64) throw new RangeError();
      for (const child of node.children) depth(child, n + 1);
    }
    depth(doc.documentElement, 0);
    return doc;
  }
  async function image(path: string) {
    check();
    const entry = entries.get(path);
    if (!entry || !images || blockedReason(entry) || entry.uncompressedSize > mediaBytes) return;
    images--;
    mediaBytes -= entry.uncompressedSize;
    const file = await extractFile(entry, signal);
    const mime = /\.png$/i.test(path) ? 'image/png' : 'image/jpeg';
    const header = rasterHeader(mime, new Uint8Array(await file.slice(0, 65536).arrayBuffer()));
    check();
    if (
      !header ||
      header.animated ||
      !header.width ||
      !header.height ||
      header.width * header.height > pixels ||
      Math.max(header.width, header.height) > RASTER_LIMITS.displayMaxSide
    )
      return;
    pixels -= header.width * header.height;
    return file.slice(0, file.size, mime);
  }
  return { xml, text, image, entries, check };
}

const skip = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'annotation',
  'tracked-changes',
  'deletion',
  'binary-data',
  'form',
  'audio',
  'video',
  'template',
]);
function plain(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  if (!(node instanceof Element) || skip.has(node.localName.toLowerCase())) return '';
  if (['br', 'line-break'].includes(node.localName)) return '\n';
  if (node.localName === 's' && !node.hasChildNodes()) return ' ';
  if (node.localName === 'tab') return '\t';
  return Array.from(node.childNodes, plain).join('');
}

type TableBudget = { cells: number; chars: number };
function odfTable(el: Element, budget: TableBudget): OfficeTable {
  const rows: OfficeRow[] = [];
  const columns = new Set<number>();
  let index = 0,
    total = 0;
  function repeat(node: Element, key: string) {
    const n = Number(attr(node, key) || 1);
    if (!Number.isSafeInteger(n) || n < 1 || n > 1048576) throw new RangeError();
    return n;
  }
  for (const row of elements(el, 'table-row')) {
    const count = repeat(row, 'number-rows-repeated');
    if (['collapse', 'filter', 'hidden'].includes(attr(row, 'visibility'))) {
      index += count;
      continue;
    }
    const cells: OfficeRow['cells'] = new Map();
    let col = 1;
    for (const cell of row.children) {
      if (!['table-cell', 'covered-table-cell'].includes(cell.localName)) continue;
      const span = repeat(cell, 'number-columns-repeated');
      const text =
        plain(cell).trim() ||
        attr(cell, 'string-value') ||
        attr(cell, 'date-value') ||
        attr(cell, 'value');
      if (text) {
        total += count * span;
        budget.cells -= count * span;
        budget.chars -= count * span * text.length;
        if (budget.cells < 0 || budget.chars < 0) throw new RangeError();
        if (total > 6000 || col + span > 16385 || text.length * span * count > 524288)
          throw new RangeError();
        for (let i = 0; i < span; i++) {
          columns.add(col + i);
          cells.set(col + i, { text });
        }
      }
      col += span;
    }
    if (cells.size)
      for (let i = 1; i <= count; i++)
        rows.push({
          index: index + i,
          cells:
            i === 1 ? cells : new Map(Array.from(cells, ([column, cell]) => [column, { ...cell }])),
        });
    index += count;
    if (index > 1048576) throw new RangeError();
  }
  return {
    tag: 'table',
    rows,
    columns: [...columns].sort((a, b) => a - b),
    sparse: columns.size * rows.length > 24000 || columns.size > 256,
  };
}

function blocksOf(root: Element, tableBudget?: TableBudget) {
  const book = !tableBudget;
  const blocks: OfficePart['blocks'] = [];
  function walk(el: Element) {
    const name = el.localName.toLowerCase();
    if (skip.has(name) || el.hasAttribute('hidden')) return;
    if (tableBudget && name === 'table') {
      const table = odfTable(el, tableBudget);
      if (table.rows.length) blocks.push(table);
      return;
    }
    if (
      [
        'h',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'p',
        'pre',
        'li',
        'figcaption',
        'td',
        'th',
      ].includes(name)
    ) {
      const tag: Paragraph['tag'] = name.startsWith('h')
        ? name === 'h2'
          ? 'h3'
          : name === 'h3'
            ? 'h4'
            : 'h2'
        : name === 'li'
          ? 'li'
          : 'p';
      const text = plain(el).trim();
      if (text) blocks.push({ tag, text });
      return;
    }
    for (const child of el.childNodes) {
      if (child instanceof Element) walk(child);
      else if (book && child.nodeType === 3 && child.textContent?.trim())
        blocks.push({ tag: 'p', text: child.textContent.trim() });
    }
  }
  walk(root);
  return blocks;
}

async function readBook(reader: ReturnType<typeof packageReader>) {
  const container = await reader.xml('META-INF/container.xml');
  const opf = localPath('', elements(container, 'rootfile')[0]?.getAttribute('full-path') ?? '');
  if (!opf || reader.entries.has('META-INF/encryption.xml')) throw new Error();
  const doc = await reader.xml(opf);
  if (doc.documentElement.localName !== 'package') throw new Error();
  const manifest = elements(doc, 'manifest')[0],
    spine = elements(doc, 'spine')[0];
  if (!manifest || !spine) throw new Error();
  const chapters = new Map<string, string>(),
    media = new Set<string>(),
    titles = new Map<string, string>();
  let nav: string | undefined, ncx: string | undefined;
  for (const item of elements(manifest, 'item')) {
    const id = attr(item, 'id'),
      path = localPath(opf, attr(item, 'href')),
      type = attr(item, 'media-type');
    if (!id || !path) continue;
    if (type === 'application/x-dtbncx+xml' && id === attr(spine, 'toc')) ncx = path;
    if (type === 'application/xhtml+xml') {
      if (chapters.has(id)) throw new Error();
      chapters.set(id, path);
      if (attr(item, 'properties').split(/\s+/).includes('nav')) nav = path;
    }
    if (
      (type === 'image/png' && /\.png$/i.test(path)) ||
      (type === 'image/jpeg' && /\.jpe?g$/i.test(path))
    )
      media.add(path);
  }
  if (nav && reader.entries.has(nav)) {
    const toc = await reader.xml(nav);
    for (const link of elements(toc, 'a')) {
      const path = localPath(nav, attr(link, 'href'));
      if (path && !titles.has(path)) titles.set(path, plain(link).trim().slice(0, 120));
    }
  }
  if (!nav && ncx && reader.entries.has(ncx)) {
    const toc = await reader.xml(ncx);
    for (const point of elements(toc, 'navPoint')) {
      const children = Array.from(point.children);
      const source = children.find((n) => n.localName === 'content');
      const label = children.find((n) => n.localName === 'navLabel');
      if (!source || !label) continue;
      const path = localPath(ncx, attr(source, 'src'));
      if (path && !titles.has(path)) titles.set(path, plain(label).trim().slice(0, 120));
    }
  }
  const parts: OfficePart[] = [];
  const seen = new Set<string>();
  for (const ref of elements(spine, 'itemref')) {
    const path = chapters.get(attr(ref, 'idref'));
    if (!path || seen.has(path)) continue;
    if (seen.size >= 150) throw new RangeError();
    seen.add(path);
    const page = await reader.xml(path);
    const body = elements(page, 'body')[0];
    if (!body || page.documentElement.localName !== 'html') throw new Error();
    const blocks = blocksOf(body);
    const pictures: Blob[] = [];
    for (const img of elements(body, 'img')) {
      const file = localPath(path, attr(img, 'src'));
      if (!file || !media.has(file)) continue;
      const blob = await reader.image(file);
      if (blob) pictures.push(blob);
    }
    if (!blocks.length && !pictures.length) continue;
    const heading = blocks.find((b) => b.tag === 'h2' || b.tag === 'h3');
    const name =
      titles.get(path) ||
      (heading && heading.tag !== 'table'
        ? heading.text
        : (elements(page, 'title')[0]?.textContent ?? ''));
    parts.push({ kind: 'epub', name: name.slice(0, 120), blocks, images: pictures });
  }
  return parts;
}

async function readOdf(reader: ReturnType<typeof packageReader>, kind: 'odt' | 'ods' | 'odp') {
  const meta = await reader.xml('META-INF/manifest.xml');
  const root = elements(meta, 'file-entry').find((n) => attr(n, 'full-path') === '/');
  if (
    !root ||
    attr(root, 'media-type') !== publicationMime[kind] ||
    elements(meta, 'encryption-data').length
  )
    throw new Error();
  const doc = await reader.xml('content.xml');
  const body = elements(doc, 'body')[0];
  const type = { odt: 'text', ods: 'spreadsheet', odp: 'presentation' }[kind];
  const content = body && Array.from(body.children).find((el) => el.localName === type);
  if (!content || doc.documentElement.localName !== 'document-content') throw new Error();
  const parts: OfficePart[] = [];
  const budget = { cells: 16000, chars: 1024 ** 2 };
  if (kind === 'odt') parts.push({ kind: 'docx', name: '', blocks: blocksOf(content, budget) });
  else
    for (const node of content.children) {
      if (
        node.localName !== (kind === 'ods' ? 'table' : 'page') ||
        attr(node, 'display') === 'false' ||
        attr(node, 'visibility') === 'hidden'
      )
        continue;
      if (parts.length >= 100) throw new RangeError();
      parts.push({
        kind: kind === 'ods' ? 'xlsx' : 'pptx',
        name: attr(node, 'name'),
        blocks: blocksOf(node, budget),
      });
    }
  return parts;
}

export async function readPublication(
  files: FileEntry[],
  kind: keyof typeof publicationMime,
  signal: AbortSignal,
) {
  const reader = packageReader(files, signal);
  if ((await reader.text('mimetype')) !== publicationMime[kind]) throw new Error();
  const parts = kind === 'epub' ? await readBook(reader) : await readOdf(reader, kind);
  reader.check();
  let size = 0,
    count = 0;
  for (const part of parts)
    for (const block of part.blocks) {
      if (block.tag === 'table') {
        for (const row of block.rows)
          for (const cell of row.cells.values()) {
            size += cell.text.length;
            count++;
          }
      } else {
        size += block.text.length;
        count++;
      }
      if (size > 1024 ** 2 || count > 16000) throw new RangeError();
    }
  if (!count && !parts.some((p) => p.images?.length)) throw new Error();
  return parts;
}
