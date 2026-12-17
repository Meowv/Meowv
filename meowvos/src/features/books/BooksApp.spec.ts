import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import type { FileReceiver, WindowFiles } from '@/contracts/files';
import BooksApp from './BooksApp.vue';

vi.mock('@/features/preferences', () => ({ usePreferencesStore: () => ({ appearance: 'light' }) }));
vi.mock('./shelf', () => ({
  useShelf: () => ({ ready: vi.fn(), rows: [], recent: [], put: vi.fn() }),
}));
vi.mock('./persistence/BookFingerprint', () => ({ createBookFingerprint: async () => 'fixture' }));
vi.mock('./persistence/coverThumbnail', () => ({ drawCoverThumbnail: vi.fn() }));
vi.mock('./publication/PublicationLoader', () => ({
  PublicationLoader: {
    open: async () => ({
      layout: 'reflowable',
      format: 'txt',
      metadata: { title: '样本', authors: [] },
      toc: [{ label: '第一章', locator: { page: 1 } }],
      paginate: async () => ({
        pageCount: 8,
        locatorForPage: (page: number) => ({ page }),
        renderPage: async () => ({ canvas: document.createElement('canvas'), dispose: vi.fn() }),
      }),
      dispose: vi.fn(),
    }),
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openReader() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') }));
  let receive!: FileReceiver;
  const files = {
    receive: (fn: FileReceiver) => {
      receive = fn;
      return () => {};
    },
  } as WindowFiles;
  const view = mount(BooksApp, { attachTo: document.body, props: { files, visible: true } });
  await receive({
    file: new File(['sample'], 'test.txt'),
    id: 'book',
    source: 'drop',
    instanceId: 'test',
    scopeKey: 'test',
    appId: 'books',
    createdAt: 0,
    signal: new AbortController().signal,
  });
  await flushPromises();
  const click = async (name: string) => {
    await view
      .findAll('button')
      .find((button) => button.text() === name || button.attributes('aria-label') === name)!
      .trigger('click');
    await flushPromises();
  };
  return { view, click };
}

it('hands focus to the reader on entry, turns a single page and consumes Esc before closing the window', async () => {
  const { view, click } = await openReader();
  try {
    await click('单页');
    await click('下一页');
    await click('目录');
    expect(view.find('.chapters').exists()).toBe(true);
    await click('沉浸');
    expect(view.find('.chapters').exists()).toBe(false);
    const reader = view.get('.library');
    expect(document.activeElement).toBe(reader.element);
    const position = () => view.get('.immersive-tools span[aria-live]').text();
    expect(position()).toBe('2 / 8');
    await reader.trigger('keydown', { key: 'ArrowRight', isComposing: true });
    await reader.trigger('keydown', { key: 'ArrowRight', metaKey: true });
    await view.get('.exit').trigger('keydown', { key: 'ArrowRight' });
    await flushPromises();
    expect(position()).toBe('2 / 8');
    await reader.trigger('keydown', { key: 'ArrowRight' });
    await flushPromises();
    expect(position()).toBe('3 / 8');
    await reader.trigger('keydown', { key: 'ArrowLeft' });
    await flushPromises();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    reader.element.dispatchEvent(escape);
    await flushPromises();
    expect(escape.defaultPrevented).toBe(true);
    expect(view.find('.exit').exists()).toBe(false);
    expect(document.activeElement?.textContent).toBe('沉浸');
    expect(view.get('footer span').text()).toBe('2 / 8');
  } finally {
    view.unmount();
  }
});

it('keeps paging available on a flat spread without hijacking zoom or the system edge', async () => {
  const { view, click } = await openReader();
  try {
    await click('沉浸');
    const canvas = view.get('.canvas').element;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));
    const gesture = async (start: number, end: number) => {
      for (const [type, clientX] of [
        ['pointerdown', start],
        ['pointerup', end],
      ] as const) {
        canvas.dispatchEvent(
          new PointerEvent(type, { bubbles: true, clientX, pointerType: 'touch', isPrimary: true }),
        );
      }
      await flushPromises();
    };
    const position = () => view.get('.immersive-tools span[aria-live]').text();
    await gesture(370, 370);
    expect(position()).toBe('3 / 8');
    await gesture(310, 90);
    expect(position()).toBe('5 / 8');
    await gesture(5, 170);
    expect(position()).toBe('5 / 8');
    await click('上一页');
    expect(position()).toBe('3 / 8');
    await click('退出沉浸');
    await click('放大');
    await click('沉浸');
    await gesture(310, 90);
    expect(position()).toBe('3 / 8');
  } finally {
    view.unmount();
  }
});
