import { expect, it } from 'vitest';
import { catalog, builtinFile, sample } from './builtin';
it('只接受同目录书籍并跳过重复、异常编码和外链', async () => {
  const html = [
    'a.pdf',
    '../b.pdf',
    'a.pdf',
    '%E4%B9%A6.epub',
    '%2Ffile.pdf',
    'https://example.com/c.txt',
    '%zz',
    'a.js',
  ]
    .map((n) => '<a href="' + n + '">abc</a>')
    .join('');
  expect(catalog(html)).toEqual(['a.pdf', '书.epub']);
  const signal = new AbortController().signal;
  expect((await builtinFile(sample, signal)).size).toBeGreaterThan(0);
  await expect(builtinFile('../a.pdf', signal)).rejects.toThrow();
});
