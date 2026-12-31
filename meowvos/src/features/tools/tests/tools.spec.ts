import { it, expect, vi, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { actionId, actionLabel } from '../session/actionIds';
import { activeLocale, defaultT } from '@/i18n';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';
import { clearToasts, dismissToast, toastItems } from '@/shared/composables/useToast';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { catalog, categories, search } from '../catalog';
import { colors, formatColorFormats, parseColor } from '../shared/colors';
import { convert } from '../modules/encoding-converter/convert';
import { compareJson, compareText, diff } from '../modules/text-json-diff/diff';
import {
  evaluatePath,
  format,
  looksLikeYaml,
  parseJsonPath,
  uncomment,
  xmlToJson,
  yamlToJson,
} from '../shared/json';
import { icoFromPng, svgFromDataUrl } from '../shared/svg';
import { move } from '../shared/move';
import { formatPageNumber, formatPattern, parsePageGroups, range } from '../modules/pdf/pages';
import { defaults, dimensions, paletteStats } from '../modules/image/paint';
import { historyOf } from '../session/history';
import { recordRecent, toggleFavorite } from '../session/usage';
import ToolsApp from '../ToolsApp.vue';
import { editInTools, toolsFeature } from '../index';
import type { FeatureWindowContext } from '@/contracts/windows';
import type { PDFDict as PDFDictType, PDFName as PDFNameType } from 'pdf-lib';
import {
  categoryLabels,
  loadSymbolCategory,
  specialSymbolCategoryIds,
} from '../modules/special-symbols/categories';
import { buildIndex, filterSymbols } from '../modules/special-symbols/search';

const removedIds = [
  'sqlite',
  'prompt-enhancer',
  'translation',
  'chinese-pronunciation',
  'chinese-stroke-order',
  'keyboard-visualizer',
  'answer-book',
  'cube-solver',
  'emoji-match',
];

afterEach(() => {
  clearToasts();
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

it('keeps the 10 tools in 3 groups and lazy-loads them', async () => {
  expect(catalog).toHaveLength(10);
  expect(categories.map((group) => group.id)).toEqual(['file', 'dev', 'daily']);
  expect(catalog.flatMap((tool) => tool.actions)).toEqual(
    expect.arrayContaining(['图片压缩', '合并 PDF', '格式化', 'Base64 解码']),
  );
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
  ['二维码识别', 1],
  ['PDF 元数据', 1],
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

it('upgrades encoding formats and surfaces specific decode errors', () => {
  expect(convert('中文\\u4e16\\u{1F44B}\\U0001F600', 'Unicode', true)).toBe('中文世👋😀');
  expect(() => convert('abc\\uZZZZ', 'Unicode', true)).toThrow(/Unicode/);
  expect(() => convert('\\uD800', 'Unicode', true)).toThrow(/代理项/);
  expect(() => convert('\uD800', 'Unicode', false)).toThrow(/代理项/);

  const hexOptions = { hexFormat: 'prefixed' as const };
  expect(convert('He!', 'Hex', false, hexOptions)).toBe('0x48 0x65 0x21');
  expect(convert('0x48 0x65, \\x21', 'Hex', true)).toBe('He!');
  expect(() => convert('48x', 'Hex', true)).toThrow(/非十六进制/);

  const urlSafe = convert('你好👋', 'Base64', false, { urlSafe: true });
  expect(urlSafe).not.toMatch(/[+/=]/);
  expect(convert(urlSafe, 'Base64', true, { urlSafe: true })).toBe('你好👋');
  expect(() => convert('!!!', 'Base64', true)).toThrow(/非法字符/);

  const fullUrl = convert('https://meowv.com/a b?x=1&y=2', 'URL', false, { urlScope: 'full' });
  expect(fullUrl).toContain('https://');
  expect(convert(fullUrl, 'URL', true, { urlScope: 'full' })).toBe('https://meowv.com/a b?x=1&y=2');
  expect(convert('&copy; &reg; &infin;', 'HTML', true)).toBe('© ® ∞');
  expect(() => convert('&#x110000;', 'HTML', true)).toThrow(/Unicode/);
});

it('produces colour formats with alpha and parses shorthand/rgb/hsl inputs', () => {
  expect(colors('#ff0000', 0.5)[0]).toBe('#ff000080');
  expect(colors('#ff0000', 0.5)[2]).toContain('hsla');
  expect(colors('bad', 1)).toEqual([]);
  expect(parseColor('#fff')).toMatchObject({ r: 255, g: 255, b: 255, a: 1 });
  expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
  const hsvCmyk = formatColorFormats(255, 0, 0, 1);
  expect(hsvCmyk.map((f) => f.label)).toEqual(['HEX', 'RGBA', 'HSLA', 'RGB', 'HSL', 'HSV', 'CMYK']);
  expect(hsvCmyk[5]!.value).toBe('hsv(0, 100%, 100%)');
  expect(hsvCmyk[6]!.value).toBe('cmyk(0%, 100%, 100%, 0%)');
});

it('preserves large numbers, comments in strings, and array order', () => {
  expect(format('{/*x*/"n":9007199254740993,"s":"https://a",}', true)).toBe(
    '{"n":9007199254740993,"s":"https://a"}',
  );
  expect(format('{"a":[1,2]}', true, '$.a.1')).toBe('2');
  expect(() => format('{}', true, '__proto__')).toThrow();
});

it('handles JSONC errors explicitly and supports safe bracket path filtering', () => {
  expect(() => uncomment('{"a":1} /* never closed')).toThrow(/未闭合的块注释/);
  expect(uncomment('{"s":"//keep"} // remove')).toContain('"//keep"');
  expect(parseJsonPath('$.items[0]["a.b"]')).toEqual(['items', '0', 'a.b']);
  const source = '{"items":[{"name":"A"}],"a.b":{"x":9007199254740993}}';
  expect(evaluatePath(source, '$.items[0].name').text).toBe('"A"');
  expect(evaluatePath(source, '["a.b"].x').text).toBe('9007199254740993');
  expect(evaluatePath(source, 'this.items[2]').found).toBe(false);

  const xmlJson = xmlToJson('<root id="1"><item>a</item><item>b</item></root>') as {
    root: { '@id': string; item: string[] };
  };
  expect(xmlJson.root['@id']).toBe('1');
  expect(xmlJson.root.item).toEqual(['a', 'b']);
});

it('converts YAML to JSON safely with readable syntax errors and paste heuristics', () => {
  expect(JSON.parse(yamlToJson('name: meowv\nversion: 2\nitems:\n  - a\n  - b\n'))).toEqual({
    name: 'meowv',
    version: 2,
    items: ['a', 'b'],
  });
  const protoResult = JSON.parse(yamlToJson('__proto__:\n  polluted: true\nsafe: 1\n')) as Record<
    string,
    unknown
  >;
  expect(Object.prototype.hasOwnProperty.call(protoResult, '__proto__')).toBe(true);
  expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  expect(() => yamlToJson('a: [1, 2')).toThrow(/YAML 语法错误/);
  expect(looksLikeYaml('name: x\nlist:\n  - 1')).toBe(true);
  expect(looksLikeYaml('{"a":1}')).toBe(false);
  expect(looksLikeYaml('普通一句话: 没有换行')).toBe(false);
});

it('aligns paired diff rows without staggered columns and applies ignore rules', () => {
  expect(diff('a\nb', 'x\na\nb')).toHaveLength(3);
  const aligned = compareText('keep\nold line\nend', 'keep\nnew line\nend');
  const changeRows = aligned.rows.filter((r) => r.type === 'change');
  expect(changeRows).toHaveLength(1);
  expect(changeRows[0]).toMatchObject({
    leftLine: 2,
    rightLine: 2,
    left: 'old line',
    right: 'new line',
  });
  expect(changeRows[0]!.leftSpans?.some((s) => s.changed)).toBe(true);
  expect(aligned.changeIndexes).toHaveLength(1);

  const ignored = compareText('A\n\n  b', 'a\nb', {
    ignore: { case: true, whitespace: true, blankLines: true },
  });
  expect(ignored.changeIndexes).toHaveLength(0);

  const bigLeft = Array.from({ length: 2600 }, (_, i) => `line ${i}`).join('\n');
  const bigRight = Array.from({ length: 2600 }, (_, i) => `line ${i + 200}`).join('\n');
  expect(() => compareText(bigLeft, bigRight)).not.toThrow();
});

it('computes JSON Pointer structural differences without losing large integer precision', () => {
  const result = compareJson(
    '{"n":9007199254740992,"t":1,"removed":"x"}',
    '{"n":9007199254740993,"t":"1","added":true}',
  );
  expect(result.differences).toHaveLength(4);
  const byKind = (k: string) => result.differences.filter((d) => d.kind === k);
  expect(byKind('modified')[0]).toMatchObject({ pointer: '/n' });
  expect(byKind('type-changed')[0]).toMatchObject({ pointer: '/t' });
  expect(byKind('removed')[0]).toMatchObject({ pointer: '/removed' });
  expect(byKind('added')[0]).toMatchObject({ pointer: '/added' });
  expect(result.summary.typeChanged).toBe(1);
});

it('uses current page order and independent copies, plus parity and split groups', () => {
  const pages = [1, 2, 3, 4].map((id) => ({ id, index: id - 1, source: 0, angle: 0 }));
  const reordered = move(pages, 2, 0);
  expect(range('1,3-4', reordered)).toEqual([3, 2, 4]);
  expect(() => range('0-1', pages)).toThrow();
  expect(range('odd', pages)).toEqual([1, 3]);
  expect(range('even', pages)).toEqual([2, 4]);
  expect(parsePageGroups('1-2;3,5', 10, true)).toEqual([
    [1, 2],
    [3, 5],
  ]);
  expect(pages[0].id).toBe(1);
});

it('never silently overwrites page number patterns and formats tokens', () => {
  expect(formatPattern('附录 A')).toBe('附录 A {n}');
  expect(formatPattern('{02}')).toBe('{02}');
  expect(formatPageNumber('第 {n} 页，共 {total} 页', 2, 10)).toBe('第 2 页，共 10 页');
  expect(formatPageNumber('{03}', 7, 100)).toBe('007');
});

it('builds vector text overlays for ASCII watermarks and page numbers instead of full-page bitmaps', async () => {
  const { PDFDocument } = await import('pdf-lib');
  const { buildPdf } = await import('../modules/pdf/pages');
  const source = await PDFDocument.create();
  source.addPage([400, 600]);
  const blob = await buildPdf(
    [
      {
        id: 1,
        source: 0,
        index: 0,
        angle: 0,
        mark: 'CONFIDENTIAL',
        numbered: true,
        pattern: 'Page {n} of {total}',
      },
    ],
    [source],
    () => 1,
  );
  const { PDFDict, PDFName } = await import('pdf-lib');
  const loaded = await PDFDocument.load(await blob.arrayBuffer());
  expect(loaded.getPageCount()).toBe(1);
  const resources = loaded.getPage(0).node.Resources();
  const xobjEntry = resources?.get(PDFName.of('XObject'));
  const xobjects = xobjEntry ? loaded.context.lookup(xobjEntry) : undefined;
  expect(xobjects).toBeInstanceOf(PDFDict);
  const dict = xobjects as PDFDictType;
  const subtypes = [...dict.values()].map((ref) => {
    const obj = loaded.context.lookup(ref) as {
      dict?: PDFDictType;
      get?: (k: PDFNameType) => unknown;
    };
    const target = obj.dict ?? obj;
    return target.get?.(PDFName.of('Subtype'))?.toString();
  });
  expect(subtypes.length).toBeGreaterThan(0);
  expect(subtypes.every((s) => s === '/Form')).toBe(true);
});

it('preserves prior image edits when undoing a batch watermark', () => {
  const a = { w: 1600, h: 1000, file: new File([], 'a.png'), recipe: defaults };
  const h = historyOf([a, a, a], vi.fn());
  h.commit(
    h.state.value.map((item, i) => ({
      ...item,
      recipe: { ...defaults, scaleMode: 'fixed', lockAspect: true, top: i ? 0 : 100, width: 800 },
    })),
  );
  h.commit(h.state.value.map((item) => ({ ...item, recipe: { ...item.recipe, mark: '示例' } })));
  h.undo();
  expect(h.state.value.map((x) => dimensions(x).height)).toEqual([450, 500, 500]);
  expect(h.state.value[0].recipe.mark).toBe('');
  h.redo();
  expect(h.state.value.every((x) => x.recipe.mark === '示例')).toBe(true);
});

it('quantizes palette colours without 16-step truncation bias', () => {
  const pixels = new Uint8ClampedArray(4096 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 255;
    pixels[i + 1] = 0;
    pixels[i + 2] = 0;
    pixels[i + 3] = 255;
  }
  const fakeCtx = { drawImage: vi.fn(), getImageData: () => ({ data: pixels }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    fakeCtx as unknown as CanvasRenderingContext2D,
  );
  const target = document.createElement('canvas');
  expect(paletteStats(target)[0]).toEqual({ color: '#ff0000', percentage: 100 });
});

it('wraps PNG bytes into a valid ICO container and self-contained SVG', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const ico = icoFromPng(png, 32, 16);
  expect(Array.from(ico.slice(0, 6))).toEqual([0, 0, 1, 0, 1, 0]);
  expect(ico[6]).toBe(32);
  expect(ico[7]).toBe(16);
  expect(Array.from(ico.slice(22, 26))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(svgFromDataUrl('data:image/png;base64,AAA', 10, 20)).toContain('<svg');
});

it('loads all 7,370 legacy symbol records with cross-category search', async () => {
  let total = 0;
  const indexes = [];
  for (const id of specialSymbolCategoryIds) {
    const items = await loadSymbolCategory(id);
    total += items.length;
    indexes.push(...buildIndex(id, items));
  }
  expect(total).toBe(7370);
  expect(categoryLabels.Popular).toBe('常用');
  for (const q of ['∞', 'infinity', '无穷', 'U+221E', 'infin', '&infin;']) {
    const found = filterSymbols(indexes, q, { limit: 50 });
    expect(
      found.some((entry) => entry.item.value === '∞'),
      `query ${q}`,
    ).toBe(true);
  }
  const copyright = filterSymbols(indexes, '版权', { category: 'all', limit: 50 });
  expect(copyright.some((entry) => entry.item.value === '©')).toBe(true);
  const euro = filterSymbols(indexes, '欧元', { category: 'Currency', limit: 50 });
  expect(euro.some((entry) => entry.item.value === '€')).toBe(true);
}, 15000);

it('opens sidebar tools in the right workspace and preserves their drafts', async () => {
  const wrapper = mountApp();
  expect(wrapper.findAll('.tools-tool-nav')).toHaveLength(10);
  expect(wrapper.findAll('[data-card-tool]')).toHaveLength(10);
  expect(wrapper.findAll('.tools-nav-heading')).toHaveLength(0);
  expect(wrapper.findAll('.tools-group-title')).toHaveLength(0);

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
  let guard: (() => boolean | Promise<boolean>) | undefined;
  const register = vi.fn((next?: () => boolean | Promise<boolean>) => {
    guard = next;
  });
  const wrapper = mountApp({ register });
  expect(guard).toBeTypeOf('function');
  expect(guard!()).toBe(true);

  await wrapper.get('[data-tool-id="encoding-converter"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('textarea').exists()).toBe(true));
  await wrapper.get('textarea').setValue('工具');

  // 弹全局提示而非模态框；关闭提示（不操作）则取消关闭、留在当前页面。
  const closingDismissed = guard!();
  await flushPromises();
  expect(wrapper.find('dialog').exists()).toBe(false);
  const toast = toastItems.value.find((item) => item.action);
  expect(toast).toBeTruthy();
  dismissToast(toast!.id);
  expect(await closingDismissed).toBe(false);

  // 点击提示上的「放弃并关闭」才确认关闭。
  const closingConfirmed = guard!();
  await flushPromises();
  const confirmItem = toastItems.value.find((item) => item.action);
  expect(confirmItem?.action?.label).toBe('放弃并关闭');
  confirmItem!.action!.run();
  expect(await closingConfirmed).toBe(true);
  wrapper.unmount();
});

it('searches actions and opens the matching PDF operation directly', async () => {
  const wrapper = mountApp();
  const input = wrapper.get('input[type="search"]');
  await input.setValue('合并 PDF');
  expect(wrapper.get('.tools-search-results').text()).toContain('合并 PDF');
  await input.trigger('keydown', { key: 'Enter', isComposing: true });
  expect(wrapper.find('nav[aria-label="操作"]').exists()).toBe(false);
  await input.trigger('keydown', { key: 'Enter' });
  await vi.waitFor(() => expect(wrapper.find('nav[aria-label="操作"]').exists()).toBe(true));
  expect(wrapper.get('nav[aria-label="操作"] button[aria-pressed="true"]').text()).toBe('合并');
  expect(wrapper.find('.tools-search-results').exists()).toBe(false);
  wrapper.unmount();
});

it('tracks recent tools in order and toggles favorites', async () => {
  expect(
    recordRecent(
      { favorites: [], recent: [{ toolId: 'pdf', lastUsedAt: 1 }] },
      'json',
      '格式化',
      2,
    ),
  ).toEqual({
    favorites: [],
    recent: [
      { toolId: 'json', actionId: 'format', lastUsedAt: 2 },
      { toolId: 'pdf', lastUsedAt: 1 },
    ],
  });
  expect(recordRecent({ favorites: [], recent: [] }, 'sqlite').recent).toEqual([]);
  expect(toggleFavorite({ favorites: [], recent: [] }, 'pdf').favorites).toEqual(['pdf']);

  const wrapper = mountApp();
  const favBefore = wrapper.get('[aria-label="收藏工具：颜色选择"]').html();
  await wrapper.get('[aria-label="收藏工具：颜色选择"]').trigger('click');
  await vi.waitFor(() =>
    expect(wrapper.find('[aria-label="取消收藏：颜色选择"]').exists()).toBe(true),
  );
  const afterToggle = wrapper.get('[aria-label="取消收藏：颜色选择"]');
  expect(afterToggle.find('.tabler-icon-star-filled').exists()).toBe(true);
  expect(afterToggle.attributes('aria-pressed')).toBe('true');
  expect(afterToggle.html()).not.toBe(favBefore);
  await sidebarNavButton(wrapper, '我的收藏').trigger('click');
  expect(visiblePage(wrapper).text()).toContain('颜色选择');

  await wrapper.get('[data-tool-id="json"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('.json-editor').exists()).toBe(true));
  expect(wrapper.find('input[aria-label="JSON 路径表达式"]').exists()).toBe(true);
  await wrapper.get('[data-tool-id="qr-code"]').trigger('click');
  await vi.waitFor(() =>
    expect(wrapper.findAll('.meowv-os-select-trigger').length).toBeGreaterThan(0),
  );
  await wrapper.get('textarea').setValue('test');
  await vi.waitFor(() => expect(wrapper.find('.qr-image').exists()).toBe(true));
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

it('queues deliveries until acknowledged in an inbox scoped to one window host and extended delivery targets', () => {
  const context = toolsFeature.windows![0].context!;
  const windows = { openFeature: vi.fn(() => true) };
  const file = new File([], 'a.pdf');
  editInTools(windows as unknown as FeatureWindowContext['windows'], file, 'pdf');
  const resolved = context({ windows, t: defaultT } as unknown as FeatureWindowContext);
  expect((resolved.props!.inbox as { value: unknown }).value).toEqual({ file, target: 'pdf' });
  editInTools(windows as unknown as FeatureWindowContext['windows'], file, 'json');
  const inbox = resolved.props!.inbox as { value: unknown };
  expect(inbox.value).toEqual({ file, target: 'pdf' });
  inbox.value = undefined;
  expect(inbox.value).toEqual({ file, target: 'json' });
  expect(resolved.titleActionStart).toBe(true);
  expect(resolved.titleAction?.component).toBe(SidebarAction);
});

it('delivers plain-text inbox files into a light tool draft', async () => {
  const { shallowRef } = await import('vue');
  const channel = shallowRef<{ file: File; target: 'encoding-converter' }>();
  const wrapper = mountApp({ inbox: channel });
  channel.value = {
    file: new File(['hello meowv'], 'note.txt', { type: 'text/plain' }),
    target: 'encoding-converter',
  };
  await vi.waitFor(() => {
    const visible = wrapper.findAll('textarea').filter((t) => isShown(t));
    expect((visible[0]!.element as HTMLTextAreaElement).value).toBe('hello meowv');
  });
  wrapper.unmount();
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
  await vi.waitFor(() => expect(wrapper.find('nav[aria-label="图片操作"]').exists()).toBe(true));
  const { default: ImageModule } = await import('../modules/image/index.vue');
  wrapper.findComponent(ImageModule).vm.$emit('dirty', true);
  await flushPromises();

  await wrapper.get('[data-tool-id="pdf"]').trigger('click');
  await flushPromises();
  expect(wrapper.get('[role="alertdialog"]').text()).toContain('图片工具');
  await wrapper.get('.toolbox').trigger('keydown', { key: 'Escape' });
  await flushPromises();
  expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
  expect(isShown(wrapper.get('nav[aria-label="图片操作"]'))).toBe(true);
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

it('keeps failed deliveries for retry and places JSON on the requested side without overwriting the other side', async () => {
  const { shallowRef } = await import('vue');
  const file = new File(['{"test":1}'], 'b.json');
  vi.spyOn(file, 'text').mockRejectedValueOnce(new Error('测试读取失败'));
  const inbox = shallowRef<{ file: File; target: 'text-json-diff' } | undefined>({
    file,
    target: 'text-json-diff',
  });
  const wrapper = mountApp({ inbox });
  await vi.waitFor(() =>
    expect(toastItems.value.some((item) => item.message.includes('测试读取失败'))).toBe(true),
  );
  expect(wrapper.find('.tools-load-error').exists()).toBe(false);
  expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  expect(inbox.value?.file).toBe(file);
  const toast = toastItems.value.find((item) => item.message.includes('测试读取失败'))!;
  expect(toast.action?.label).toBe('重试');
  dismissToast(toast.id, 'action');
  toast.action!.run();
  await vi.waitFor(() => expect(wrapper.find('dialog').exists()).toBe(true));
  await wrapper.findAll('dialog button').at(-1)!.trigger('click');
  await vi.waitFor(() => expect(inbox.value).toBeUndefined());
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  await wrapper.get('button[aria-label="复制修改后内容"]').trigger('click');
  expect(writeText).toHaveBeenLastCalledWith('{"test":1}');
  await wrapper.get('button[aria-label="复制原始内容"]').trigger('click');
  expect(writeText).toHaveBeenLastCalledWith('');
  wrapper.unmount();
});

it('keeps empty workspaces neutral and only records actual tool activity', async () => {
  const wrapper = mountApp();
  await wrapper.get('[data-tool-id="image"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('.drop-hint').exists()).toBe(true));
  expect(wrapper.find('.img-params').exists()).toBe(false);
  expect(wrapper.find('.img-op-nav .primary').exists()).toBe(false);
  expect(wrapper.text()).not.toContain('0 / 1');
  await wrapper.get('[data-tool-id="json"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('.json-editor').exists()).toBe(true));
  expect(wrapper.text()).not.toContain('✓ JSON 有效');
  expect(wrapper.text()).not.toContain('✓ 等待输入');
  expect(wrapper.find('.path-drawer').exists()).toBe(false);
  await sidebarNavButton(wrapper, '最近使用').trigger('click');
  expect(visiblePage(wrapper).find('.tools-list').exists()).toBe(false);
  wrapper.unmount();
});

it('stores only catalog actions and deduplicates recent actions without losing order', () => {
  const initial = { recent: [], favorites: [] };
  const saved = recordRecent(
    recordRecent(recordRecent(initial, 'image', '图片压缩', 1), 'image', '图片裁剪', 2),
    'image',
    '图片压缩',
    3,
  );
  expect(saved.recent.map((r) => r.actionId)).toEqual(['compress', 'crop']);
  expect(recordRecent(saved, 'image', 'arbitrary text')).toBe(saved);
  expect(toggleFavorite(saved, 'image:图片裁剪').favorites).toEqual(['image:crop']);
});

it('changes tool and action labels without changing favorite IDs', () => {
  const pdf = catalog.find((tool) => tool.id === 'pdf')!;
  const previous = activeLocale.value;
  try {
    activeLocale.value = 'zh';
    const saved = actionLabel('pdf', 'merge');
    expect(saved).toBe('合并 PDF');
    activeLocale.value = 'en';
    expect(pdf.title).toBe('PDF Tools');
    expect(pdf.actions).toContain('Merge PDFs');
    expect(actionId('pdf', saved)).toBe('merge');
    expect(actionId('pdf', 'Merge PDFs')).toBe('merge');
    expect(search('Merge PDFs')[0]?.tool.id).toBe('pdf');
    expect(() => range('bad', [])).toThrow(/page/i);
    activeLocale.value = 'zh';
    expect(pdf.actions).toContain(saved);
  } finally {
    activeLocale.value = previous;
  }
});
