import { expect, it } from 'vitest';
import type { FileEntry } from '@zip.js/zip.js';
import { readOffice } from './office';

function part(filename: string, xml: string) {
  const bytes = new TextEncoder().encode(xml);
  return {
    filename,
    uncompressedSize: bytes.length,
    async getData(stream: WritableStream<Uint8Array>) {
      const writer = stream.getWriter();
      await writer.write(bytes);
      await writer.close();
    },
  } as unknown as FileEntry;
}
const signal = new AbortController().signal;
it('reads text runs in document order and ignores markup and embedded objects', async () => {
  const data = part(
    'word/document.xml',
    '<w:document xmlns:w="urn:test"><w:p><w:t>甲</w:t><w:t>乙</w:t></w:p><w:p><w:t>&lt;img&gt;</w:t></w:p></w:document>',
  );
  expect(await readOffice([data], 'docx', signal)).toEqual([
    { name: 'document.xml', lines: ['甲乙', '<img>'] },
  ]);
});
it('orders slide parts numerically', async () => {
  const slides = [10, 2].map((n) =>
    part('ppt/slides/slide' + n + '.xml', '<p><t>' + n + '</t></p>'),
  );
  expect((await readOffice(slides, 'pptx', signal)).map((p) => p.lines)).toEqual([['2'], ['10']]);
});
it('resolves shared strings and cached spreadsheet values without evaluating formulas', async () => {
  const entries = [
    part('xl/sharedStrings.xml', '<sst><si><t>名称</t></si></sst>'),
    part(
      'xl/worksheets/sheet1.xml',
      '<row><c r="A1" t="s"><v>0</v></c><c r="B1"><f>1+1</f><v>2</v></c><c r="D1" t="inlineStr"><is><t>备注</t></is></c></row>',
    ),
  ];
  expect((await readOffice(entries, 'xlsx', signal))[0]?.lines).toEqual([
    'A1\t名称',
    'B1\t2',
    'D1\t备注',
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
