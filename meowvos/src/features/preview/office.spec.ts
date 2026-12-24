import { mount } from '@vue/test-utils';
import OfficePreview from './OfficePreview.vue';
import { expect, it } from 'vitest';
import type { FileEntry } from '@zip.js/zip.js';
import { readOffice as parseOffice, columnLabel } from './office';

function part(filename: string, xml: string) {
  const bytes = new TextEncoder().encode(xml);
  return {
    filename,
    uncompressedSize: bytes.length,
    compressedSize: bytes.length,
    async getData(stream: WritableStream<Uint8Array>) {
      const writer = stream.getWriter();
      await writer.write(bytes);
      await writer.close();
    },
  } as unknown as FileEntry;
}
function readOffice(files: FileEntry[], kind: 'docx' | 'xlsx' | 'pptx', signal: AbortSignal) {
  const [path, type] = {
    docx: ['word/document.xml', 'wordprocessingml.document'],
    pptx: ['ppt/presentation.xml', 'presentationml.presentation'],
    xlsx: ['xl/workbook.xml', 'spreadsheetml.sheet'],
  }[kind];
  const entries = [
    ...files,
    part(
      '[Content_Types].xml',
      '<Types><Override PartName="/' +
        path +
        '" ContentType="application/vnd.openxmlformats-officedocument.' +
        type +
        '.main+xml"/></Types>',
    ),
    part(
      '_rels/.rels',
      '<Relationships><Relationship Type="urn:test/officeDocument" Target="' +
        path +
        '"/></Relationships>',
    ),
  ];
  if (kind === 'xlsx' && !files.some((f) => f.filename === path)) {
    entries.push(
      part(path, '<workbook xmlns:r="urn:r"><sheets><sheet r:id="sheet"/></sheets></workbook>'),
      part(
        'xl/_rels/workbook.xml.rels',
        '<Relationships><Relationship Id="sheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
    );
  }
  return parseOffice(entries, kind, signal);
}
const signal = new AbortController().signal;
it('reads text runs in document order and ignores markup and embedded objects', async () => {
  const data = part(
    'word/document.xml',
    '<w:document xmlns:w="urn:test"><w:p><w:t>甲</w:t><w:t>乙</w:t></w:p><w:p><w:t>&lt;img&gt;</w:t></w:p></w:document>',
  );
  expect(await readOffice([data], 'docx', signal)).toEqual([
    {
      kind: 'docx',
      name: '',
      blocks: [
        { tag: 'p', text: '甲乙' },
        { tag: 'p', text: '<img>' },
      ],
    },
  ]);
});
it('rejects an orphan slide or document without its package manifest', async () => {
  const slide = part('ppt/slides/slide1.xml', '<p><t>Slide</t></p>');
  await expect(readOffice([slide], 'pptx', signal)).rejects.toThrow();
  await expect(
    parseOffice([part('word/document.xml', '<p><t>Hello</t></p>')], 'docx', signal),
  ).rejects.toThrow();
});
it('resolves shared strings and cached spreadsheet values without evaluating formulas', async () => {
  const entries = [
    part('xl/sharedStrings.xml', '<sst><si><t>名称</t></si></sst>'),
    part(
      'xl/worksheets/sheet1.xml',
      '<row><c r="A1" t="s"><v>0</v></c><c r="B1"><f>1+1</f><v>2</v></c><c r="D1" t="inlineStr"><is><t>备注</t></is></c></row>',
    ),
  ];
  const grid = (await readOffice(entries, 'xlsx', signal))[0].blocks[0];
  if (grid.tag !== 'table') throw new Error();
  expect(grid.columns).toEqual([1, 2, 4]);
  expect(Array.from(grid.rows[0].cells.values()).map((cell) => cell.text)).toEqual([
    '名称',
    '2',
    '备注',
  ]);
});
it('rejects DTDs, oversized parts and aborted previews', async () => {
  const file = part('word/document.xml', '<!DOCTYPE doc><doc/>');
  await expect(readOffice([file], 'docx', signal)).rejects.toThrow();
  await expect(readOffice([file], 'docx', AbortSignal.abort())).rejects.toThrow();
  Object.defineProperty(file, 'uncompressedSize', { value: 5 * 1024 ** 2 });
  await expect(readOffice([file], 'docx', signal)).rejects.toThrow(RangeError);
});

it('limits nesting even for tiny XML parts', async () => {
  const entry = part('word/document.xml', '<p>'.repeat(70) + '<t>text</t>' + '</p>'.repeat(70));
  await expect(readOffice([entry], 'docx', signal)).rejects.toThrow(RangeError);
});

it('preserves Word structure, breaks and tabs without rendering embedded content', async () => {
  const doc = part(
    'word/document.xml',
    '<document xmlns:w="urn:w"><p><pPr><pStyle w:val="Heading2"/></pPr><r><t>Title</t></r></p><tbl><tr><tc><p><t>Cell</t></p></tc></tr></tbl><p><pPr><numPr/></pPr><t>A</t><br/><t>B</t><tab/><t>C</t><drawing><t>skip</t></drawing></p></document>',
  );
  const parts = await readOffice([doc], 'docx', signal);
  const view = mount(OfficePreview, { props: { parts } });
  expect(view.get('h3').text()).toBe('Title');
  expect(view.get('td').text()).toBe('Cell');
  expect(view.get('.bullet').text()).toBe('A\nB\tC');
  view.unmount();
});

it('keeps empty slides in presentation order, with no external or orphan slides', async () => {
  const parts = await readOffice(
    [
      part(
        'ppt/presentation.xml',
        '<presentation xmlns:r="urn:r"><sldIdLst><sldId id="4" r:id="b"/><sldId id="5" r:id="a"/><sldId r:id="external"/></sldIdLst></presentation>',
      ),
      part(
        'ppt/_rels/presentation.xml.rels',
        '<Relationships><Relationship Id="a" Target="slides/slide1.xml"/><Relationship Id="b" Target="/ppt/slides/slide3.xml"/><Relationship Id="external" Target="slides/slide2.xml" TargetMode="External"/></Relationships>',
      ),
      part('ppt/slides/slide1.xml', '<p><t>Second</t></p>'),
      part('ppt/slides/slide2.xml', '<!DOCTYPE x><x/>'),
      part('ppt/slides/slide3.xml', '<sld/>'),
    ],
    'pptx',
    signal,
  );
  expect(parts.map((p) => p.blocks)).toEqual([[], [{ tag: 'p', text: 'Second' }]]);
  const view = mount(OfficePreview, { props: { parts } });
  expect(view.find('.empty').exists()).toBe(true);
  await view.get('[aria-label="下一页"]').trigger('click');
  expect(view.get('article').text()).toBe('Second');
  view.unmount();
});
it('respects workbook order, skips hidden data and searches across sheets', async () => {
  const parts = await readOffice(
    [
      part(
        'xl/workbook.xml',
        '<workbook xmlns:r="urn:x"><sheets><sheet r:id="b" name="Beta"/><sheet r:id="h" name="Hidden" state="veryHidden"/><sheet r:id="a" name="Alpha"/></sheets></workbook>',
      ),
      part(
        'xl/_rels/workbook.xml.rels',
        '<Relationships><Relationship Id="a" Target="worksheets/sheet1.xml"/><Relationship Id="b" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="h" Target="worksheets/sheet3.xml"/></Relationships>',
      ),
      part(
        'xl/worksheets/sheet1.xml',
        '<worksheet><row r="1048576"><c r="XFD1048576"><v>target</v></c></row></worksheet>',
      ),
      part(
        'xl/worksheets/sheet2.xml',
        '<worksheet><cols><col min="2" max="3" hidden="1"/></cols><row hidden="1"><c><v>ignore</v></c></row><row><c t="b"><v>1</v></c><c><v>skip</v></c><c><f>NOW()</f></c></row></worksheet>',
      ),
      part('xl/worksheets/sheet3.xml', '<!DOCTYPE x><x/>'),
    ],
    'xlsx',
    signal,
  );
  expect(parts.map((p) => p.name)).toEqual(['Beta', 'Alpha']);
  const view = mount(OfficePreview, { props: { parts } });
  expect(view.findAll('td').map((el) => el.text())).toEqual(['TRUE']);
  await view.get('input').setValue('TARGET');
  expect(view.get('[data-hit="current"]').text()).toBe('target');
  expect(view.get('tbody th').text()).toBe('1048576');
  expect(view.get('thead').text()).toContain('XFD');
  expect(view.findAll('td')).toHaveLength(1);
  view.unmount();
});
it('bounds sparse grids and rejects invalid references or duplicate members', async () => {
  const data = part(
    'xl/worksheets/sheet1.xml',
    '<row>' +
      Array.from({ length: 257 }, (_, i) => '<c r="' + columnLabel(i + 1) + '1"><v>1</v></c>').join(
        '',
      ) +
      '</row>',
  );
  expect((await readOffice([data], 'xlsx', signal))[0].blocks[0]).toMatchObject({ sparse: true });
  await expect(readOffice([data, data], 'xlsx', signal)).rejects.toThrow();
  await expect(
    readOffice([part(data.filename, '<row><c r="XFE2"><v>0</v></c></row>')], 'xlsx', signal),
  ).rejects.toThrow();
});

it.each([-1, 1, NaN])('rejects inconsistent Office part lengths (%s)', async (delta) => {
  const file = part('word/document.xml', '<p><t>ok</t></p>');
  Object.defineProperty(file, 'uncompressedSize', { value: file.uncompressedSize + delta });
  await expect(readOffice([file], 'docx', signal)).rejects.toThrow();
});

it('formats cached spreadsheet dates and percentages without evaluating formulas', async () => {
  const parts = await readOffice(
    [
      part(
        'xl/styles.xml',
        '<styleSheet><cellXfs><xf numFmtId="14"/><xf numFmtId="10"/><xf numFmtId="166"/></cellXfs></styleSheet>',
      ),
      part(
        'xl/worksheets/sheet1.xml',
        '<row><c><v>61</v></c><c s="1"><f>unknown()</f><v>0.127</v></c><c s="2"><v>0.12</v></c></row>',
      ),
    ],
    'xlsx',
    signal,
  );
  const grid = parts[0].blocks[0];
  if (grid.tag !== 'table') throw new Error();
  expect(Array.from(grid.rows[0].cells.values(), (v) => v.text)).toEqual([
    '1900-03-01',
    '12.70%',
    '0.12',
  ]);
});
it('extracts only referenced internal PNG files', async () => {
  const bytes = Uint8Array.from(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRZ0AAAAASUVORK5CYII=',
      'base64',
    ),
  );
  const image = {
    filename: 'word/media/a.png',
    compressedSize: bytes.length,
    uncompressedSize: bytes.length,
    async getData(stream: WritableStream<Uint8Array>) {
      const writer = stream.getWriter();
      await writer.write(bytes);
      await writer.close();
    },
  } as unknown as FileEntry;
  const files = [
    part(
      'word/document.xml',
      '<document><p><t>content</t><drawing><blip embed="a"/></drawing></p></document>',
    ),
    image,
  ];
  const rel = (mode: string) =>
    part(
      'word/_rels/document.xml.rels',
      '<Relationships><Relationship Id="a" Type="urn:test/image" Target="media/a.png" TargetMode="' +
        mode +
        '"/></Relationships>',
    );
  expect((await readOffice([...files, rel('External')], 'docx', signal))[0].images).toBeUndefined();
  expect((await readOffice([...files, rel('Internal')], 'docx', signal))[0].images?.[0].type).toBe(
    'image/png',
  );
});
