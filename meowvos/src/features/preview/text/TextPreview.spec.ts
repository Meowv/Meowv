import { mount } from '@vue/test-utils';
import { it, expect, vi } from 'vitest';
import TextPreview from './TextPreview.vue';
import { structuredText } from './structured';
import { inspectPreview, createPreviewTextReader } from '@/core/files/preview';
function show(name: string, currentText: string) {
  return mount(TextPreview, {
    props: {
      name,
      currentText,
      encoding: 'utf-8',
      complete: true,
      textIndex: 0,
      pagedText: false,
      textLoading: false,
      canReadNext: false,
    },
  });
}
it('preserves duplicate keys and numbers and refuses unsafe XML', () => {
  expect(structuredText('x.json', '{"a":1e8,"a":1234567890123456789}')?.pretty).toContain(
    '"a": 1e8,\n  "a": 1234567890123456789',
  );
  expect(structuredText('x.xml', '<r><a>b</a></r>')?.pretty).toBe('<r>\n  <a>b</a>\n</r>');
  expect(structuredText('x.xml', '<r>one <b/> two</r>')?.pretty).toBe('<r>one <b/> two</r>');
  for (const invalid of ['<x>', '<!DOCTYPE x><x/>', '<!ENTITY ext SYSTEM "file:///test"><x/>'])
    expect(structuredText('x.xml', invalid)).toBeUndefined();
});
it('filters and cycles numeric column ordering without changing source', async () => {
  const text = '10,cat\n2,dog';
  const v = show('x.csv', text);
  const sort = v.get('thead button');
  await sort.trigger('click');
  expect(v.get('td').text()).toBe('2');
  await v.get('.filters input').setValue('cat');
  expect(v.findAll('tbody tr')).toHaveLength(1);
  await v.get('.text-tools button').trigger('click');
  expect(v.get('pre').text()).toBe(text);
  v.unmount();
});
it('locates literal matches and moves between them in source', async () => {
  const v = show('x.md', '# a.* b.*');
  const input = v.get('input');
  await input.setValue('.*');
  expect(v.get('mark').text()).toBe('.*');
  expect(v.text()).toContain('1 / 2');
  await input.trigger('keydown', { key: 'Enter' });
  expect(v.text()).toContain('2 / 2');
  await input.trigger('keydown', { key: 'Escape' });
  expect(v.find('mark').exists()).toBe(false);
  v.unmount();
});
it('decodes legacy Chinese text and rejects embedded binary controls', async () => {
  const file = new File([Uint8Array.of(0xd6, 0xd0, 0xce, 0xc4)], 'a.txt');
  expect(await inspectPreview(file)).toEqual({ kind: 'text', encoding: 'gb18030' });
  expect((await createPreviewTextReader(file, 'gb18030').readNext()).text).toBe('中文');
  expect(await inspectPreview(new File([file, Uint8Array.of(0)], 'b.txt'))).toMatchObject({
    kind: 'info',
  });
});
it('renders fresh content after changing encoding', async () => {
  const v = show('x.md', '# first');
  await vi.waitFor(() => expect(v.get('h1').text()).toBe('first'));
  await v.setProps({ currentText: '# second', encoding: 'big5' });
  await vi.waitFor(() => expect(v.get('h1').text()).toBe('second'));
  v.unmount();
});
it.each([
  ['x.json', '{"a":[1,2],"a":12345678901234567890}', '"a": 12345678901234567890'],
  ['x.xml', '<a><b><c>hello</c></b></a>', '<c>hello</c>'],
])('folds nested data without changing source %s', async (name, text, expected) => {
  const view = show(name, text);
  await view
    .findAll('button')
    .find((b) => b.text() === '树形')!
    .trigger('click');
  expect(view.findAll('details')).toHaveLength(2);
  expect(view.text()).toContain(expected);
  await view.get('button').trigger('click');
  expect(view.get('pre').text()).toBe(text);
  view.unmount();
});

it('keeps JSONC strings intact and isolates malformed JSONL lines', () => {
  expect(structuredText('x.jsonc', '{/*skip*/"url":"https://a/,,}",//note\n}')?.pretty).toContain(
    '"https://a/,,}"',
  );
  const view = show('x.jsonl', '{"a":1}\n\n<bad>\n{"b":2}');
  expect(view.text()).toContain('#3 ⚠ <bad>');
  expect(view.find('bad').exists()).toBe(false);
  expect(view.text()).toContain('"b": 2');
  view.unmount();
});
it('renders subtitles as literal timed text', () => {
  const view = show('x.vtt', 'WEBVTT\n\n00:00.000 --> 00:01.000\n<img src="remote">');
  expect(view.find('img').exists()).toBe(false);
  expect(view.get('table').text()).toContain('<img src="remote">');
  view.unmount();
});
it('shows HTML as inert source', async () => {
  const text = '<!DOCTYPE html><html><body><script>alert(1)</script></body></html>';
  const view = show('page.html', text);
  await vi.waitFor(() => expect(view.get('pre').text()).toContain('alert(1)'), { timeout: 5000 });
  expect(view.find('iframe, object, embed, script').exists()).toBe(false);
  view.unmount();
});
it('samples only complete CSV lines at row, cell and chunk boundaries', () => {
  const rows = 'a,b\n'.repeat(500);
  expect(structuredText('x.csv', rows)?.sampled).toBe(false);
  expect(structuredText('x.csv', rows + 'c,d')?.rows).toHaveLength(500);
  expect(structuredText('x.csv', 'a,b\n"c\nd",e', false)?.rows).toEqual([['a', 'b']]);
  const max = ('x,'.repeat(11) + 'x\n').repeat(500);
  expect(structuredText('x.csv', max)?.sampled).toBe(false);
  expect(structuredText('x.csv', max + 'x')?.sampled).toBe(true);
});
