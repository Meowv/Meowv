import { it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { catalog, categories, search } from '../catalog';
import { colors } from '../shared/colors';
import { convert } from '../modules/encoding-converter/convert';
import { diff } from '../modules/text-json-diff/diff';
import { format } from '../shared/json';
import { move } from '../shared/move';
import { range } from '../modules/pdf/pages';
import { defaults, dimensions } from '../modules/image/paint';
import { historyOf } from '../session/history';
import { recordRecent, toggleFavorite } from '../session/usage';
import ToolsApp from '../ToolsApp.vue';
import { editInTools, toolsFeature } from '../index';
import type { FeatureWindowContext } from '@/contracts/windows';

const removedIds = [
  'sqlite',
  'prompt-enhancer',
  'translation',
  'chinese-pronunciation',
  'chinese-stroke-order',
  'keyboard-visualizer',
  'calculation-paper',
  'answer-book',
  'cube-solver',
  'emoji-match',
];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  const state = windowSidebarState('tools');
  state.narrow = false;
  state.sidebarOpen = true;
  state.drawerOpen = false;
});

function mountApp(props: Record<string, unknown> = {}) {
  return mount(ToolsApp, {
    props: { t: defaultT, visible: true, register: vi.fn(), ...props },
  });
}
function sidebarNavButton(wrapper: ReturnType<typeof mountApp>, label: string) {
  const item = wrapper
    .findAll('.tools-nav .desktop-nav-item')
    .find((node) => node.text().includes(label));
  expect(item, label).toBeTruthy();
  return item!;
}
function isShown(node: { element: Element }): boolean {
  let el: Element | null = node.element;
  while (el) {
    if ((el as HTMLElement).style?.display === 'none') return false;
    el = el.parentElement;
  }
  return true;
}
function visiblePage(wrapper: ReturnType<typeof mountApp>) {
  const page = wrapper.findAll('.tools-page').find((node) => isShown(node));
  expect(page).toBeTruthy();
  return page!;
}

it('keeps only the 9 retained tools in 3 groups and lazy-loads them', async () => {
  expect(catalog).toHaveLength(9);
  expect(categories.map((group) => group.id)).toEqual(['file', 'dev', 'daily']);
  expect(catalog.flatMap((tool) => tool.actions)).toHaveLength(21);
  for (const id of removedIds) expect(catalog.some((tool) => tool.id === id)).toBe(false);
  for (const tool of catalog) {
    expect(defaultT('tools.' + tool.id)).toBe(tool.title);
    expect(defaultT('tools.desc.' + tool.id)).not.toBe('tools.desc.' + tool.id);
    expect((await tool.load()).default).toBeTruthy();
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
  ['sqlite', 0],
  ['魔方', 0],
  ['翻译', 0],
  ['笔顺', 0],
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
it('produces colour formats with alpha', () => {
  expect(colors('#ff0000', 0.5)[0]).toBe('#ff000080');
  expect(colors('#ff0000', 0.5)[2]).toContain('hsla');
  expect(colors('bad', 1)).toEqual([]);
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

it('opens sidebar tools in the right workspace and preserves their drafts', async () => {
  const wrapper = mountApp();
  expect(wrapper.findAll('.tools-tool-nav')).toHaveLength(9);
  expect(wrapper.findAll('[data-card-tool]')).toHaveLength(9);

  await wrapper.get('[data-tool-id="encoding-converter"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('textarea').exists()).toBe(true));
  expect(wrapper.get('[data-tool-id="encoding-converter"]').attributes('aria-current')).toBe(
    'page',
  );
  await wrapper.get('textarea').setValue('工具');

  await sidebarNavButton(wrapper, '全部工具').trigger('click');
  expect(
    wrapper.get('[data-tool-id="encoding-converter"]').attributes('aria-current'),
  ).toBeUndefined();
  await wrapper.get('[data-tool-id="encoding-converter"]').trigger('click');
  await flushPromises();
  expect(isShown(wrapper.get('.tools-workspace textarea'))).toBe(true);
  expect((wrapper.get('.tools-workspace textarea').element as HTMLTextAreaElement).value).toBe(
    '工具',
  );
  expect(wrapper.get('.tools-sidebar').isVisible()).toBe(true);
  wrapper.unmount();
});

it('registers close guard that protects unsaved drafts', async () => {
  let guard: (() => boolean) | undefined;
  const register = vi.fn((next?: () => boolean) => {
    guard = next;
  });
  const wrapper = mountApp({ register });
  expect(guard).toBeTypeOf('function');
  expect(guard!()).toBe(true);

  await wrapper.get('[data-tool-id="encoding-converter"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('textarea').exists()).toBe(true));
  await wrapper.get('textarea').setValue('工具');
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(guard!()).toBe(false);
  wrapper.unmount();
});

it('searches actions and opens the matching PDF operation directly', async () => {
  const wrapper = mountApp();
  const input = wrapper.get('input[type="search"]');
  await input.setValue('合并 PDF');
  expect(wrapper.get('.tools-search-results').text()).toContain('合并 PDF');
  await input.trigger('keydown', { key: 'Enter', isComposing: true });
  expect(wrapper.find('select[aria-label="操作"]').exists()).toBe(false);
  await input.trigger('keydown', { key: 'Enter' });
  await vi.waitFor(() => expect(wrapper.find('select[aria-label="操作"]').exists()).toBe(true));
  expect((wrapper.get('select[aria-label="操作"]').element as HTMLSelectElement).value).toBe(
    '合并 PDF',
  );
  expect(wrapper.find('.tools-search-results').exists()).toBe(false);
  wrapper.unmount();
});

it('tracks recent tools in order and toggles favorites', async () => {
  expect(recordRecent({ favorites: [], recent: ['pdf'] }, 'json')).toEqual({
    favorites: [],
    recent: ['json', 'pdf'],
  });
  expect(recordRecent({ favorites: [], recent: [] }, 'sqlite').recent).toEqual([]);
  expect(toggleFavorite({ favorites: [], recent: [] }, 'pdf').favorites).toEqual(['pdf']);

  const wrapper = mountApp();
  await wrapper.get('[aria-label="收藏工具：颜色选择器"]').trigger('click');
  await sidebarNavButton(wrapper, '我的收藏').trigger('click');
  expect(visiblePage(wrapper).text()).toContain('颜色选择器');

  await wrapper.get('[data-tool-id="json"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('textarea[placeholder*="JSON"]').exists()).toBe(true));
  await wrapper.get('[data-tool-id="qr-code"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.findAll('select').length).toBeGreaterThan(0));
  await flushPromises();

  await sidebarNavButton(wrapper, '最近使用').trigger('click');
  const firstRecent = visiblePage(wrapper).get('[data-card-tool]').attributes('data-card-tool');
  expect(firstRecent).toBe('qr-code');
  wrapper.unmount();
});

it('collapses the inline sidebar from the window title button', async () => {
  const wrapper = mountApp();
  const state = windowSidebarState('tools');
  const toggle = mount(SidebarAction, {
    props: { state, t: defaultT, controls: 'tools-app-sidebar' },
  });
  expect(wrapper.get('.toolbox').attributes('data-sidebar')).toBe('true');
  await toggle.get('button').trigger('click');
  await flushPromises();
  expect(wrapper.get('.toolbox').attributes('data-sidebar')).toBe('false');
  await toggle.get('button').trigger('click');
  await flushPromises();
  expect(wrapper.get('.toolbox').attributes('data-sidebar')).toBe('true');
  toggle.unmount();
  wrapper.unmount();
});

it('offers a one-shot inbox scoped to one window host and window sidebar action', () => {
  const context = toolsFeature.windows![0].context!;
  const windows = { openFeature: vi.fn(() => true) };
  const file = new File([], 'a.pdf');
  editInTools(windows as unknown as FeatureWindowContext['windows'], file, 'pdf');
  const resolved = context({ windows, t: defaultT } as unknown as FeatureWindowContext);
  expect((resolved.props!.inbox as { value: unknown }).value).toEqual({ file, target: 'pdf' });
  expect(resolved.titleActionStart).toBe(true);
  expect(resolved.titleAction?.component).toBe(SidebarAction);
});

it('keeps one lazy entry per module directory', () => {
  const modules = import.meta.glob('../modules/*/index.vue');
  expect(Object.keys(modules).sort()).toEqual(
    catalog.map((t) => '../modules/' + t.id + '/index.vue').sort(),
  );
});

it('cancels switching from a dirty heavy workspace without losing it', async () => {
  const wrapper = mountApp();
  await wrapper.get('[data-tool-id="image"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('select[aria-label="图片操作"]').exists()).toBe(true));
  const { default: ImageModule } = await import('../modules/image/index.vue');
  wrapper.findComponent(ImageModule).vm.$emit('dirty', true);
  await flushPromises();

  await wrapper.get('[data-tool-id="pdf"]').trigger('click');
  await flushPromises();
  expect(wrapper.get('[role="alertdialog"]').text()).toContain('图片工具');
  await wrapper.get('.toolbox').trigger('keydown', { key: 'Escape' });
  await flushPromises();
  expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
  expect(isShown(wrapper.get('select[aria-label="图片操作"]'))).toBe(true);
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

it('converts phrases locally with opencc', async () => {
  const { Converter } = await import('opencc-js');
  expect(Converter({ from: 'cn', to: 'tw' })('头发，发展')).toBe('頭髮，發展');
});
