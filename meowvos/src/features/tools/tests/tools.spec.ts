import { reactive } from 'vue';
import { it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { catalog, search } from '../catalog';
import { colors } from '../shared/colors';
import { numbers } from '../modules/calculation-paper/numbers';
import { convert } from '../modules/encoding-converter/convert';
import { diff } from '../modules/text-json-diff/diff';
import { format } from '../shared/json';
import { move } from '../shared/move';
import { range } from '../modules/pdf/pages';
import { defaults, dimensions } from '../modules/image/paint';
import { historyOf } from '../session/history';
import ToolsApp from '../ToolsApp.vue';
import Online from '../components/Online.vue';
import Match from '../modules/emoji-match/index.vue';
import { editInTools, toolsFeature } from '../index';
import type { FeatureWindowContext } from '@/contracts/windows';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('loads all distinct localised entries without starting a service', async () => {
  expect(new Set(catalog.map((t) => t.id)).size).toBe(19);
  expect(catalog.flatMap((t) => t.actions)).toHaveLength(21);
  for (const t of catalog) {
    expect(defaultT('tools.' + t.id)).toBe(t.title);
    expect((await t.load()).default).toBeTruthy();
  }
}, 20000);
it.each([
  ['水印', 2],
  ['合并', 3],
  ['转图片', 1],
  ['GIF', 2],
  ['JSON', 2],
  ['qr', 1],
  ['bmzh', 1],
  ['视频转 GIF', 1],
  ['不存在的工具', 0],
] as const)('search %s', (query, n) => expect(search(query)).toHaveLength(n));
it.each(['Hex', 'URL', 'Base64', 'Unicode', 'HTML'])('%s round trip', (mode) => {
  const raw = '中文 & <👨‍👩‍👧> "';
  expect(convert(convert(raw, mode), mode, true)).toBe(raw);
});
it('rejects invalid hex and UTF8', () => {
  expect(() => convert('abc', 'Hex', true)).toThrow();
  expect(() => convert('ff', 'Hex', true)).toThrow();
});
it('recognises signed decimals and ignores dates and numbered references', () => {
  expect(numbers('2026-12-25 编号 888 -1,234.50\n+.2', true)).toEqual([[-1234.5], [0.2]]);
  expect(colors('#ff0000', 0.5)[0]).toBe('#ff000080');
});
it('preserves large numbers, comments in strings, and array order', () => {
  expect(format('{/*x*/"n":9007199254740993,"s":"https://a",}', true)).toBe(
    '{"n":9007199254740993,"s":"https://a"}',
  );
  expect(format('{"a":[1,2]}', true, '$.a.1')).toBe('2');
  expect(() => format('{}', true, '__proto__')).toThrow();
  expect(
    diff(
      format('{"b":1,"a":[2,3]}', false, '', true),
      format('{"a":[2,3],"b":1}', false, '', true),
    ),
  ).toEqual([]);
  expect(diff('a\nb', 'x\na\nb')).toEqual([{ line: 1, next: 'x' }]);
});
it('uses current page order and independent copies', () => {
  const pages = [1, 2, 3, 4].map((id) => ({ id, index: id - 1, source: 0, angle: 0 }));
  const reordered = move(pages, 2, 0);
  expect(range('1,3-4', reordered)).toEqual([3, 2, 4]);
  expect(() => range('0-1', pages)).toThrow();
  expect(pages[0].id).toBe(1);
});
it('preserves prior image edits when undoing a batch watermark', () => {
  const a = { w: 1600, h: 1000, file: new File([], 'a.png'), recipe: defaults };
  const h = historyOf([a, a, a], vi.fn());
  h.commit(
    h.state.value.map((item, i) => ({
      ...item,
      recipe: { ...defaults, top: i ? 0 : 100, width: 800 },
    })),
  );
  h.commit(h.state.value.map((item) => ({ ...item, recipe: { ...item.recipe, mark: '示例' } })));
  h.undo();
  expect(h.state.value.map((x) => dimensions(x).height)).toEqual([450, 500, 500]);
  expect(h.state.value[0].recipe.mark).toBe('');
  h.redo();
  expect(h.state.value.every((x) => x.recipe.mark === '示例')).toBe(true);
});
it('restores draft and respects composition and cancellation', async () => {
  const register = vi.fn();
  const wrapper = mount(ToolsApp, { props: { t: defaultT, visible: true, register } });
  const input = wrapper.get('input');
  await input.setValue('bmzh');
  await input.trigger('keydown', { key: 'Enter', isComposing: true });
  expect(wrapper.find('textarea').exists()).toBe(false);
  await input.trigger('keydown', { key: 'Enter' });
  await vi.waitFor(() => expect(wrapper.find('textarea').exists()).toBe(true));
  await wrapper.get('textarea').setValue('工具');
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(register.mock.calls[0][0]()).toBe(false);
  await wrapper.get('textarea').trigger('keydown', { key: 'Escape' });
  await wrapper.get('.tiles button').trigger('click');
  await flushPromises();
  expect(wrapper.get('textarea').element.value).toBe('工具');
  wrapper.unmount();
});
it('offers a one-shot inbox scoped to one window host', () => {
  const context = toolsFeature.windows![0].context!;
  const windows = { openFeature: vi.fn(() => true) };
  const file = new File([], 'a.pdf');
  editInTools(windows as unknown as FeatureWindowContext['windows'], file, 'pdf');
  const props = context({ windows } as unknown as FeatureWindowContext).props!;
  expect((props.inbox as { value: unknown }).value).toEqual({ file, target: 'pdf' });
  expect(
    (context({ windows: {} } as FeatureWindowContext).props!.inbox as { value: unknown }).value,
  ).toBeUndefined();
});
it('sends only on manual HTTPS submission, without storing credentials', async () => {
  const fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'translated' } }] }),
  }));
  vi.stubGlobal('fetch', fetch);
  const draft = reactive({ model: 'example', text: 'hello', url: 'http://example.invalid' });
  const wrapper = mount(Online, { props: { id: 'translation', draft } });
  expect(wrapper.get('.primary').attributes('disabled')).toBeDefined();
  await wrapper.get('input').setValue('https://example.invalid/v1/chat/completions');
  await wrapper.get('input[type=password]').setValue('fixture');
  expect(fetch).not.toHaveBeenCalled();
  await wrapper.get('.primary').trigger('click');
  await flushPromises();
  expect(fetch).toHaveBeenCalledWith(
    'https://example.invalid/v1/chat/completions',
    expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
  );
  expect(JSON.stringify(draft)).not.toContain('fixture');
  wrapper.unmount();
});
it('creates exactly one pair per round', async () => {
  const w = mount(Match, { props: { active: true } });
  for (let i = 0; i < 20; i++) {
    const tiles = w.findAll('.board button').map((b) => b.text());
    expect(new Set(tiles).size).toBe(19);
    await w.get('.bar button').trigger('click');
  }
  w.unmount();
});
it('keeps one lazy entry per module directory', () => {
  const modules = import.meta.glob('../modules/*/index.vue');
  expect(Object.keys(modules).sort()).toEqual(
    catalog.map((t) => '../modules/' + t.id + '/index.vue').sort(),
  );
});
it('cancels switching heavy workspaces without losing the SQL draft', async () => {
  const wrapper = mount(ToolsApp, { props: { t: defaultT, visible: true, register: vi.fn() } });
  const open = async (id: string) => {
    await wrapper
      .get('.tiles')
      .findAll('button')
      [catalog.findIndex((t) => t.id === id)].trigger('click');
    await flushPromises();
  };
  await open('sqlite');
  await vi.waitFor(() => expect(wrapper.find('textarea').exists()).toBe(true));
  await wrapper.get('textarea').setValue('select 42');
  await wrapper.get('header button').trigger('click');
  await open('image');
  expect(wrapper.get('[role=alertdialog]').text()).toContain('SQLite');
  await wrapper.get('[role=alertdialog]').trigger('keydown', { key: 'Escape' });
  await open('sqlite');
  expect(wrapper.get('textarea').element.value).toBe('select 42');
  wrapper.unmount();
});
it('uses crop ratio before scaling and applies asymmetric padding last', () => {
  const item = {
    w: 900,
    h: 600,
    file: new File([], 'a'),
    recipe: { ...defaults, aspect: 1, percent: 50, splitPadding: true, margins: [1, 2, 3, 4] },
  };
  expect(dimensions(item)).toMatchObject({ width: 306, height: 304, top: 1, left: 4 });
  expect(() => dimensions({ ...item, recipe: { ...item.recipe, left: 900 } })).toThrow();
});
it('converts phrases and reads polyphonic characters locally', async () => {
  const { Converter } = await import('opencc-js');
  expect(Converter({ from: 'cn', to: 'tw' })('头发，发展')).toBe('頭髮，發展');
  const { pinyin } = await import('pinyin-pro');
  expect(pinyin('行', { multiple: true })).toContain('háng');
});
