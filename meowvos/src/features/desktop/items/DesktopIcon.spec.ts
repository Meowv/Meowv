import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resolveFaviconUrl } from '@/shared/site-icons/faviconCache';
import type { DesktopItem } from '@/domain/desktop';
import DesktopIcon from './DesktopIcon.vue';

vi.mock('@/shared/site-icons/faviconCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/site-icons/faviconCache')>()),
  invalidateFavicon: vi.fn(async () => {}),
  resolveFaviconUrl: vi.fn(),
}));

const base = '/api/v1/os/catalog/favicons?size=64';
const NativeURL = URL;
let wrapper: VueWrapper | undefined;
let enterViewport: () => void;

function link(id: string, icon?: string): DesktopItem {
  return { id, type: 'link', title: id, url: `https://${id}.example.test`, icon };
}

function open(children: DesktopItem[]) {
  wrapper = mount(DesktopIcon, {
    props: {
      item: { id: 'folder', type: 'folder', title: '视频', children },
      faviconBaseUrl: base,
    },
    global: { plugins: [createPinia()] },
  });
  return wrapper;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal(
    'URL',
    class extends NativeURL {
      static revokeObjectURL = vi.fn();
    },
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        enterViewport = () =>
          callback(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.mocked(resolveFaviconUrl).mockResolvedValue('blob:icon');
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
});

it('loads favicon previews when the folder enters the viewport and caps them at nine', async () => {
  const children = Array.from({ length: 10 }, (_, i) => link(`site-${i}`));
  const icon = open(children);
  await flushPromises();
  expect(resolveFaviconUrl).not.toHaveBeenCalled();

  enterViewport();
  await flushPromises();
  expect(icon.findAll('img')).toHaveLength(9);
  expect(vi.mocked(resolveFaviconUrl).mock.calls.map(([, key]) => key)).toEqual(
    children.slice(0, 9).map((child) => `64:${child.url}`),
  );
});

it.each([
  { size: undefined, span: [1, 1], preview: [3, 3] },
  { size: 'slim', span: [1, 2], preview: [1, 3] },
  { size: 'small', span: [2, 1], preview: [3, 1] },
  { size: 'medium', span: [2, 2], preview: [2, 2] },
  { size: 'portrait', span: [2, 3], preview: [2, 3] },
  { size: 'tall', span: [2, 4], preview: [2, 4] },
] as const)(
  'adapts the folder span and preview grid for $size',
  async ({ size, span, preview }) => {
    const children = Array.from({ length: 12 }, (_, i) => link(`site-${i}`));
    const icon = open(children);
    await icon.setProps({
      item: { id: 'folder', type: 'folder', title: '视频', children, widgetSize: size },
    });
    enterViewport();
    await flushPromises();

    expect(icon.findAll('img')).toHaveLength(preview[0] * preview[1]);
    expect(icon.get('.folder-icon-grid').attributes('style')).toContain(
      `--folder-cols: ${preview[0]}`,
    );
    expect(icon.get('.folder-icon-grid').attributes('style')).toContain(
      `--folder-rows: ${preview[1]}`,
    );
    if (size) {
      expect(icon.classes()).toEqual(
        expect.arrayContaining([`col-span-${span[0]}`, `row-span-${span[1]}`]),
      );
      expect(icon.get('[data-icon-tile]').classes()).toContain('h-full');
    } else {
      expect(icon.classes()).not.toContain('desktop-folder-sized');
      expect(icon.get('[data-icon-tile]').classes()).toContain('w-[56px]');
    }
  },
);

it.each([
  [1, 1],
  [2, 1],
  [3, 1],
  [4, 2],
  [5, 2],
  [6, 2],
  [7, 2],
  [8, 2],
  [9, 3],
  [12, 3],
])('shows %i links using the expected 1x1 folder preview grid', async (count, side) => {
  const icon = open(Array.from({ length: count }, (_, index) => link(`preview-${index}`, '🎵')));
  await flushPromises();
  enterViewport();
  await flushPromises();
  const grid = icon.get('.folder-icon-grid');
  expect(grid.attributes('style')).toContain(`--folder-cols: ${side}`);
  expect(grid.attributes('style')).toContain(`--folder-rows: ${side}`);
  expect(grid.findAll('a')).toHaveLength(side * side);
  expect(grid.element.children).toHaveLength(side * side);
});

it('omits unused thumbnail slots in expanded folders and keeps the 1x1 preview grid', async () => {
  const children = [link('a', '📺'), link('b', '🎵'), link('c', '🎨')];
  const icon = open(children);
  const original = { id: 'folder', type: 'folder' as const, title: '视频', children };
  await flushPromises();
  enterViewport();
  await flushPromises();
  expect(icon.get('.folder-icon-grid').element.children).toHaveLength(1);
  expect(icon.findAll('.folder-preview-cell')).toHaveLength(1);
  expect(icon.find('.folder-preview-cell--compact').exists()).toBe(false);

  await icon.setProps({ item: { ...original, widgetSize: 'tall' } });
  const preview = icon.get('.folder-icon-grid--compact');
  expect(preview.attributes('style')).toContain('--folder-cols: 2');
  expect(preview.attributes('style')).toContain('--folder-rows: 2');
  expect(preview.element.children).toHaveLength(3);
  expect(preview.findAll('.folder-preview-cell--compact')).toHaveLength(3);

  await icon.setProps({
    item: { ...original, widgetSize: 'tall', children: children.slice(0, 1) },
  });
  expect(preview.attributes('style')).toContain('--folder-cols: 1');
  expect(preview.attributes('style')).toContain('--folder-rows: 1');
  expect(preview.element.children).toHaveLength(1);
});

it('clears the truncated label while renaming so only the input text is visible', async () => {
  const icon = open([]);
  await icon.setProps({ item: { id: 'folder', type: 'folder', title: '未命名文件夹' } });
  expect(icon.get('button').text()).toBe('未命名文件夹');
  await icon.setProps({ renaming: true });
  expect(icon.get('button').text()).toBe('');
  expect(icon.get<HTMLInputElement>('input').element.value).toBe('未命名文件夹');
});

it('distinguishes an empty folder from a single-item preview', async () => {
  const icon = open([]);
  expect(icon.find('[data-empty-folder-glyph]').exists()).toBe(true);
  await icon.setProps({
    item: { id: 'folder', type: 'folder', title: '视频', children: [link('one', '📺')] },
  });
  enterViewport();
  await flushPromises();
  expect(icon.find('[data-empty-folder-glyph]').exists()).toBe(false);
  expect(icon.get('.folder-icon-grid--single').text()).toBe('📺');
});

it('uses fill-based keyboard focus and drop feedback without a white ring', async () => {
  const icon = open([]);
  expect(icon.get('button').classes()).not.toContain('focus-visible:bg-white/10');
  expect(
    icon
      .get('button')
      .classes()
      .some((name) => name.includes('ring-')),
  ).toBe(false);
  await icon.setProps({ isDropTarget: true });
  expect(icon.get('[data-icon-tile]').classes()).toContain('folder-icon-drop-target-soft');
  expect(
    icon
      .get('[data-icon-tile]')
      .classes()
      .some((name) => name.startsWith('ring-')),
  ).toBe(false);
});

it('keeps explicit icons and uses initials when a preview image does not load', async () => {
  vi.mocked(resolveFaviconUrl).mockRejectedValue(new Error('offline'));
  const icon = open([
    link('emoji', '📺'),
    link('custom', 'https://example.test/icon.png'),
    link('missing'),
    link('extra', '🎵'),
  ]);
  await flushPromises();
  enterViewport();
  await flushPromises();

  const grid = icon.get('.folder-icon-grid');
  expect(grid.text()).toContain('📺');
  expect(grid.findAll('.site-icon__letter').map((letter) => letter.text())).toEqual(['M']);
  await grid.get('img').trigger('error');
  expect(grid.findAll('.site-icon__letter').map((letter) => letter.text())).toEqual(['C', 'M']);
});

it('renders each visible preview as its own safe link outside the folder button', async () => {
  const target = link('one', '📺');
  const icon = open([target, { ...link('unsafe'), url: 'javascript:alert(1)' }]);
  await flushPromises();
  enterViewport();
  await flushPromises();

  const preview = icon.get('a');
  expect(preview.attributes('href')).toBe(target.url);
  expect(preview.attributes('target')).toBe('_blank');
  expect(preview.attributes('rel')).toBe('noopener noreferrer');
  expect(icon.get('button').find('a').exists()).toBe(false);
  expect(icon.findAll('a')).toHaveLength(1);
  await preview.trigger('click');
  expect(icon.emitted('activate')).toBeUndefined();
});
