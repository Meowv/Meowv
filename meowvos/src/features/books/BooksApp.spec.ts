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
    open: async (file: File) => {
      if (file.name === 'bad.epub') throw new Error('invalid EPUB');
      const pageCount = file.name === 'one.txt' ? 1 : file.name === 'odd.txt' ? 7 : 8;
      return {
        layout: 'reflowable',
        format: 'txt',
        metadata: { title: file.name, authors: [] },
        toc: [
          { label: file.name === 'replacement.txt' ? '新书章节' : '第一章', locator: { page: 1 } },
          ...(pageCount > 1 ? [{ label: '下一章', locator: { page: 4 } }] : []),
        ],
        paginate: async () => ({
          pageCount,
          locatorForPage: (page: number) => ({ page }),
          pageForLocator: (locator: { page: number }) => locator.page,
          renderPage: async () => ({ canvas: document.createElement('canvas'), dispose: vi.fn() }),
        }),
        dispose: vi.fn(),
      };
    },
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openReader(name = 'test.txt') {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') }));
  let receive!: FileReceiver;
  const files = {
    receive: (fn: FileReceiver) => {
      receive = fn;
      return () => {};
    },
  } as WindowFiles;
  const view = mount(BooksApp, { attachTo: document.body, props: { files, visible: true } });
  const load = async (filename: string) =>
    receive({
      file: new File(['sample'], filename),
      id: 'book',
      source: 'drop',
      instanceId: 'test',
      scopeKey: 'test',
      appId: 'books',
      createdAt: 0,
      signal: new AbortController().signal,
    });
  await load(name);
  await flushPromises();
  const click = async (name: string) => {
    await view
      .findAll('button')
      .find((button) => button.text() === name || button.attributes('aria-label') === name)!
      .trigger('click');
    await flushPromises();
  };
  return { view, click, load };
}

it('hands focus to the reader on entry, turns a single page and consumes Esc before closing the window', async () => {
  const { view, click } = await openReader();
  try {
    await click('排版');
    await click('单页');
    await click('排版');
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
    expect(position()).toBe('3–4 / 8');
    await gesture(310, 90);
    expect(position()).toBe('5–6 / 8');
    await gesture(5, 170);
    expect(position()).toBe('5–6 / 8');
    await click('上一页');
    expect(position()).toBe('3–4 / 8');
    await click('退出沉浸');
    await click('排版');
    await click('放大');
    await click('排版');
    await click('沉浸');
    await gesture(310, 90);
    expect(position()).toBe('3–4 / 8');
  } finally {
    view.unmount();
  }
});

it('opens the current outline below the immersive toolbar and returns focus one layer at a time', async () => {
  const { view, click } = await openReader();
  try {
    await click('沉浸');
    await click('目录');
    const panel = view.get('.chapters');
    const trigger = view.get('.immersive-tools button[aria-controls]');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    expect(trigger.attributes('aria-controls')).toBe(panel.attributes('id'));
    expect(document.activeElement).toBe(panel.get('button').element);
    await panel.get('button').trigger('keydown', { key: 'Escape', isComposing: true });
    expect(view.find('.chapters').exists()).toBe(true);
    await panel.get('button').trigger('keydown', { key: 'Escape' });
    expect(view.find('.chapters').exists()).toBe(false);
    expect(view.find('.immersive-tools').exists()).toBe(true);
    expect(document.activeElement).toBe(trigger.element);
    await trigger.trigger('keydown', { key: 'Escape', repeat: true });
    expect(view.find('.immersive-tools').exists()).toBe(true);
    await click('目录');
    await click('下一章');
    expect(view.get('.immersive-tools span').text()).toBe('4–5 / 8');
    expect(document.activeElement).toBe(trigger.element);
    await trigger.trigger('keydown', { key: 'Escape' });
    expect(view.find('.immersive-tools').exists()).toBe(false);
    expect(document.activeElement?.textContent?.trim()).toBe('沉浸');
  } finally {
    view.unmount();
  }
});

it.each([
  ['test.txt', '7–8 / 8'],
  ['odd.txt', '7 / 7'],
  ['one.txt', '1 / 1'],
])('reports the visible last flat spread and stops at its edges: %s', async (file, lastRange) => {
  const { view, click } = await openReader(file);
  try {
    const next = () =>
      view.findAll<HTMLButtonElement>('footer button').find((b) => b.text() === '下一页')!;
    const previous = () =>
      view.findAll<HTMLButtonElement>('footer button').find((b) => b.text() === '上一页')!;
    expect(previous().element.disabled).toBe(true);
    for (let i = 0; i < 4 && !next().element.disabled; i++) {
      next().element.focus();
      await click('下一页');
    }
    if (file !== 'one.txt') expect(document.activeElement).toBe(view.get('.library').element);
    expect(view.get('footer span').text()).toBe(lastRange);
    expect(next().element.disabled).toBe(true);
    expect(view.findAll('.canvas canvas')).toHaveLength(file === 'test.txt' ? 2 : 1);
    await view.get('.library').trigger('keydown', { key: 'ArrowRight' });
    expect(view.get('footer span').text()).toBe(lastRange);
    await click('沉浸');
    expect(view.get('.immersive-tools span').text()).toBe(lastRange);
    expect(
      view.get<HTMLButtonElement>('.immersive-tools button[aria-label="下一页"]').element.disabled,
    ).toBe(true);
    expect(view.get('.immersive-tools span').attributes('aria-label')).toMatch(
      /第 7 至 8 页|第 [17] 页/,
    );
  } finally {
    view.unmount();
  }
});

it('clears previous-book controls when parsing fails, and restores only the new book outline on success', async () => {
  const { view, click, load } = await openReader();
  try {
    await click('目录');
    expect(view.get('.chapters').text()).toContain('第一章');
    await expect(load('bad.epub')).rejects.toMatchObject({ code: 'read', presented: true });
    await flushPromises();
    expect(view.get('.reader-state').text()).toContain('无法阅读这本书');
    expect(view.find('.chapters').exists()).toBe(false);
    expect(view.find('footer').exists()).toBe(false);
    expect(view.findAll('.reader header button').map((b) => b.text())).toEqual(['‹ 书架']);
    await load('replacement.txt');
    await flushPromises();
    await click('目录');
    expect(view.get('.chapters').text()).toContain('新书章节');
    expect(view.get('.chapters').text()).not.toContain('第一章');
  } finally {
    view.unmount();
  }
});

it('keeps page navigation outside typography, preserves typography focus during a reflow and closes on Escape', async () => {
  const { view, click, load } = await openReader();
  try {
    expect(view.find('footer select').exists()).toBe(false);
    const trigger = view
      .findAll<HTMLButtonElement>('.reader-tools button')
      .find((item) => item.text() === '排版')!;
    await click('排版');
    const panel = view.get('.layout-panel');
    const theme = panel.get<HTMLSelectElement>('select');
    expect(document.activeElement).toBe(theme.element);
    await theme.setValue('warm');
    await flushPromises();
    expect(view.find('.layout-panel').exists()).toBe(true);
    expect(document.activeElement).toBe(theme.element);
    await theme.trigger('keydown', { key: 'Escape' });
    await flushPromises();
    expect(view.find('.layout-panel').exists()).toBe(false);
    expect(document.activeElement).toBe(trigger.element);
    await click('目录');
    expect(view.get('.chapters [aria-current="location"]').text()).toBe('第一章');
    await click('下一章');
    await click('目录');
    expect(view.get('.chapters [aria-current="location"]').text()).toBe('下一章');
    await click('排版');
    await expect(load('bad.epub')).rejects.toMatchObject({ code: 'read', presented: true });
    await flushPromises();
    expect(view.find('.layout-panel').exists()).toBe(false);
  } finally {
    view.unmount();
  }
});
