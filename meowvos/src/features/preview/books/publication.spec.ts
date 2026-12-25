import { it, expect, vi } from 'vitest';
import type { FileEntry } from '@zip.js/zip.js';
import { publicationMime } from '@/domain/fileFormats';
import { readPublication } from './publication';
import { comicPages } from '../archive/archive';

const signal = new AbortController().signal;
function file(filename: string, content = 'abc') {
  const bytes = new TextEncoder().encode(content);
  return {
    filename,
    uncompressedSize: bytes.length,
    compressedSize: bytes.length,
    externalFileAttributes: 0,
    getData: vi.fn(async (stream: WritableStream<Uint8Array>) => {
      const writer = stream.getWriter();
      await writer.write(bytes);
      await writer.close();
    }),
  } as unknown as FileEntry;
}
function book() {
  return [
    file('mimetype', publicationMime.epub),
    file('META-INF/container.xml', '<container><rootfile full-path="OEBPS/book.opf"/></container>'),
    file(
      'OEBPS/book.opf',
      '<package><manifest><item id="toc" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/><item id="a" href="c/first.xhtml" media-type="application/xhtml+xml"/><item id="b" href="c/second.xhtml" media-type="application/xhtml+xml"/><item id="outside" href="https://invalid/a" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="b"/><itemref idref="outside"/><itemref idref="a"/></spine></package>',
    ),
    file(
      'OEBPS/nav.xhtml',
      '<html><body><nav><a href="c/second.xhtml#part">目录标题</a></nav></body></html>',
    ),
    file('OEBPS/c/first.xhtml', '<html><body><p>Last</p></body></html>'),
    file(
      'OEBPS/c/second.xhtml',
      '<html><body><h1>Start</h1><p>Hello<script>evil</script> there<img src="https://invalid/img"/></p><iframe>skip</iframe></body></html>',
    ),
  ];
}
it('uses EPUB spine order and local navigation without active markup', async () => {
  const parts = await readPublication(book(), 'epub', signal);
  expect(parts).toHaveLength(2);
  expect(parts[0].name).toBe('目录标题');
  expect(parts[0].blocks).toEqual([
    { tag: 'h2', text: 'Start' },
    { tag: 'p', text: 'Hello there' },
  ]);
  expect(parts[1].blocks).toEqual([{ tag: 'p', text: 'Last' }]);
});
it('rejects missing, encrypted, mismatched and oversized books', async () => {
  const files = book();
  await expect(readPublication(files.slice(0, -1), 'epub', signal)).rejects.toThrow();
  await expect(
    readPublication([...files, file('META-INF/encryption.xml')], 'epub', signal),
  ).rejects.toThrow();
  await expect(readPublication(files, 'odt', signal)).rejects.toThrow();
  await expect(readPublication(files, 'epub', AbortSignal.abort())).rejects.toThrow();
  vi.mocked(files[2].getData).mockClear();
  Object.defineProperty(files[2], 'uncompressedSize', { value: 9000000 });
  await expect(readPublication(files, 'epub', signal)).rejects.toThrow();
  expect(files[2].getData).not.toHaveBeenCalled();
});
function odf(kind: 'ods' | 'odt' | 'odp', body: string) {
  const mime = publicationMime[kind];
  return [
    file('mimetype', mime),
    file(
      'META-INF/manifest.xml',
      '<manifest><file-entry full-path="/" media-type="' + mime + '"/></manifest>',
    ),
    file('content.xml', '<document-content><body>' + body + '</body></document-content>'),
  ];
}
it('reads ODF headings, pages and cached cells, preserving sparse columns', async () => {
  const docs = await readPublication(
    odf('odt', '<text><h>Intro</h><p>A<span>B</span></p></text>'),
    'odt',
    signal,
  );
  expect(docs[0].blocks).toEqual([
    { tag: 'h2', text: 'Intro' },
    { tag: 'p', text: 'AB' },
  ]);
  const slides = await readPublication(
    odf('odp', '<presentation><page><p>1</p></page><page><p>2</p></page></presentation>'),
    'odp',
    signal,
  );
  expect(slides).toHaveLength(2);
  const parts = await readPublication(
    odf(
      'ods',
      '<spreadsheet><table name="data"><table-row><table-cell number-columns-repeated="4"/><table-cell formula="hidden" value="7"/></table-row></table></spreadsheet>',
    ),
    'ods',
    signal,
  );
  const table = parts[0].blocks[0];
  if (table.tag !== 'table') throw new Error();
  expect(table.columns).toEqual([5]);
  expect(table.rows[0].cells.get(5)?.text).toBe('7');
});
it('rejects entities and repeated-cell expansion', async () => {
  const files = odf('odt', '<text><p>AA</p></text>');
  files[2] = file('content.xml', '<!DOCTYPE a><document-content/>');
  await expect(readPublication(files, 'odt', signal)).rejects.toThrow();
  await expect(
    readPublication(
      odf(
        'ods',
        '<spreadsheet><table><table-row number-rows-repeated="900000"><table-cell value="1"/></table-row></table></spreadsheet>',
      ),
      'ods',
      signal,
    ),
  ).rejects.toThrow(RangeError);
});
it('orders comic pages naturally and skips unsafe or unsupported entries without extraction', () => {
  const files = [
    '10.jpg',
    '2.png',
    '../a.jpg',
    'x.svg',
    '__MACOSX/1.png',
    '.hidden.png',
    'x.zip',
  ].map((name) => file(name));
  expect(comicPages(files).map((f) => f.filename)).toEqual(['2.png', '10.jpg']);
  for (const f of files) expect(f.getData).not.toHaveBeenCalled();
});
