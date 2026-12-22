import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import { expect, it, vi } from 'vitest';
import type { WindowFiles } from '@/contracts/files';
import type { WindowCommand } from '@/shared/windows/commands';

const windowCommands = vi.hoisted(() => ({ register: vi.fn(), hosted: false }));
vi.mock('@/shared/windows/commands', async (original) => ({
  ...(await original<typeof import('@/shared/windows/commands')>()),
  useWindowCommands(...args: unknown[]) {
    windowCommands.register(...args);
    return windowCommands.hosted;
  },
}));
import { useDocuments } from './useDocuments';
import DocumentWindow from './DocumentWindow.vue';

it('keeps the narrow welcome page accessible, even after deleting the last document', async () => {
  let resize!: (width: number) => void;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: (items: unknown[]) => void) {
        resize = (width) => callback([{ contentRect: { width } }]);
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const files = { receive: () => () => {} } as unknown as WindowFiles;
  let docs!: ReturnType<typeof useDocuments<string>>;
  const view = mount(
    defineComponent({
      setup() {
        docs = useDocuments(
          { files, visible: true },
          'whiteboard',
          'excalidraw',
          async () => '',
          async () => new Blob(),
        );
        return () => h(DocumentWindow<string>, { docs, files, name: '白板', icon: 'whiteboard' });
      },
    }),
  );
  try {
    await nextTick();
    resize(1080);
    await nextTick();
    expect(view.find('aside').exists()).toBe(false);
    await view.get('[aria-label="文档列表"]').trigger('click');
    expect(view.find('aside').exists()).toBe(true);
    resize(412);
    await nextTick();
    expect(view.find('aside').exists()).toBe(false);
    await view.get('[aria-label="文档列表"]').trigger('click');
    expect(view.find('aside').exists()).toBe(true);
    await view.get('.dismiss').trigger('click');
    expect(view.find('aside').exists()).toBe(false);
    docs.current.value = {
      id: 'sample',
      title: '文档',
      content: '',
      createdAt: 1,
      updatedAt: 1,
      revision: 'a',
    };
    await view.get('[aria-label="文档列表"]').trigger('click');
    vi.stubGlobal('confirm', () => true);
    await docs.remove();
    expect(docs.current.value).toBeUndefined();
    await nextTick();
    expect(view.find('aside').exists()).toBe(false);
    expect(view.get('.welcome .primary').text()).toBe('新建白板');
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
  expect(disconnect).toHaveBeenCalled();
});

it('peels only the compact document drawer and restores focus even if the trigger is focused', async () => {
  const files = { receive: () => () => {} } as unknown as WindowFiles;
  const view = mount(
    defineComponent({
      setup() {
        const docs = useDocuments(
          { files, visible: true },
          'whiteboard',
          'excalidraw',
          async () => '',
          async () => new Blob(),
        );
        return () => h(DocumentWindow<string>, { docs, files, name: '白板', icon: 'whiteboard' });
      },
    }),
    { attachTo: document.body },
  );
  const unhandled = vi.fn();
  window.addEventListener('keydown', unhandled);
  try {
    const button = view.get<HTMLButtonElement>('[aria-label="文档列表"]');
    await button.trigger('click');
    const search = view.get('aside input');
    expect(document.activeElement).toBe(search.element);
    expect(view.get('main').attributes()).toHaveProperty('inert');
    for (const flags of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
      await search.trigger('keydown', { key: 'Escape', ...flags });
      expect(view.find('aside').exists()).toBe(true);
    }
    unhandled.mockClear();
    button.element.focus();
    await button.trigger('keydown', { key: 'Escape' });
    expect(view.find('aside').exists()).toBe(false);
    expect(view.get('main').attributes()).not.toHaveProperty('inert');
    expect(document.activeElement).toBe(button.element);
    expect(unhandled).not.toHaveBeenCalled();
    await button.trigger('keydown', { key: 'Escape' });
    expect(unhandled).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener('keydown', unhandled);
    view.unmount();
  }
});

it('keeps narrow file actions in one keyboard menu and opens the selected command once', async () => {
  const pick = vi.fn();
  const extra = vi.fn();
  const sendCopy = vi.fn();
  const files = { receive: () => () => {}, pick } as unknown as WindowFiles;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly update: (entries: unknown[]) => void) {}
      observe() {
        this.update([{ contentRect: { width: 560 } }]);
      }
      disconnect() {}
    },
  );
  const view = mount(
    defineComponent({
      setup() {
        const docs = useDocuments(
          { files, visible: true },
          'whiteboard',
          'excalidraw',
          async () => '',
          async () => new Blob(),
        );
        docs.current.value = {
          id: 'example',
          title: '很长'.repeat(30),
          content: '',
          createdAt: 1,
          updatedAt: 1,
          revision: 'a',
        };
        docs.status.value = '已保存到此浏览器';
        return () =>
          h(
            DocumentWindow<string>,
            {
              docs,
              files,
              name: '白板',
              icon: 'whiteboard',
              fileActions: [{ id: 'upload-test', label: '导入图片', run: extra }],
              exportActions: [{ id: 'export-test', label: '导出 PNG', run: sendCopy }],
            },
            { export: () => h('span', '宽窗导出') },
          );
      },
    }),
    { attachTo: document.body },
  );
  try {
    await nextTick();
    const trigger = view.get<HTMLButtonElement>('header [aria-label="文件"]');
    expect(view.get('header').text()).not.toContain('宽窗导出');
    expect(view.get('[role="status"]').text()).toContain('已保存到此浏览器');
    trigger.element.focus();
    await trigger.trigger('keydown', { key: 'ArrowDown' });
    expect(trigger.attributes('aria-expanded')).toBe('true');
    const menu = document.querySelector('[role="menu"][aria-label="文件"]')!;
    expect(menu.querySelectorAll('[role="menuitem"]')).toHaveLength(6);
    expect(menu.textContent).toContain('保存当前版本');
    expect(menu.textContent).not.toContain('最近打开的文件');
    expect(document.activeElement?.textContent).toContain('新建文档');
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await nextTick();
    expect(document.activeElement).toBe(trigger.element);
    await trigger.trigger('click');
    const action = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
      (button) => button.textContent?.includes('导出 PNG'),
    )!;
    action.click();
    await nextTick();
    expect(sendCopy).toHaveBeenCalledExactlyOnceWith(trigger.element);
    expect(pick).not.toHaveBeenCalled();
    expect(extra).not.toHaveBeenCalled();
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it('shares a window title command, view menu and retained drawer, without losing local file actions', async () => {
  const pick = vi.fn();
  const write = vi.fn();
  const create = vi.fn();
  const files = { receive: () => () => {}, pick } as unknown as WindowFiles;
  const frame = document.createElement('div');
  frame.dataset.windowFrame = '';
  const button = document.createElement('button');
  button.dataset.windowCommand = 'view.toggle-sidebar';
  frame.append(button);
  document.body.append(frame);
  windowCommands.hosted = true;
  windowCommands.register.mockClear();
  const view = mount(
    defineComponent({
      setup() {
        const docs = useDocuments(
          { files, visible: true },
          'whiteboard',
          'excalidraw',
          async () => '',
          async () => new Blob(),
        );
        docs.current.value = {
          id: 'diagram',
          title: '非常长的样例文档 😀 with a title that must remain available',
          content: '',
          createdAt: 1,
          updatedAt: 1,
          revision: 'a',
        };
        return () =>
          h(DocumentWindow<string>, {
            docs,
            files,
            name: '白板',
            icon: 'whiteboard',
            onCreate: create,
            exportActions: [{ id: 'json', label: '导出 JSON', run: write }],
          });
      },
    }),
    { attachTo: frame },
  );

  const commands = windowCommands.register.mock.calls[0]?.[0] as () => WindowCommand[];
  const key = windowCommands.register.mock.calls[0]?.[1] as () => string;
  const title = windowCommands.register.mock.calls[0]?.[2] as () => string;
  const sidebar = () => commands().find(({ id }) => id === 'view.toggle-sidebar')!;
  try {
    expect(windowCommands.register).toHaveBeenCalledOnce();
    expect(sidebar()).toMatchObject({
      section: 'view',
      placement: 'leading',
      label: '显示文档列表',
      expanded: false,
    });
    expect(view.find('header [aria-label="文档列表"]').exists()).toBe(false);
    expect(view.find('header [aria-label="重命名"]').exists()).toBe(true);
    expect(title()).toContain('非常长的样例文档');
    expect(key()).toMatch(/diagram:\d+/);
    expect(sidebar().controls).toBeUndefined();
    expect(view.find('aside').exists()).toBe(false);

    sidebar().invoke('menu');
    await nextTick();
    expect(document.activeElement).toBe(view.get('aside input').element);
    expect(sidebar()).toMatchObject({ label: '隐藏文档列表', expanded: true });
    expect(view.get('aside').attributes('id')).toBe(sidebar().controls);
    expect(view.get('main').attributes()).toHaveProperty('inert');
    await view.get('aside input').setValue('保留筛选');
    view.get<HTMLElement>('aside .doc-list').element.scrollTop = 35;
    button.focus();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await nextTick();
    expect(document.activeElement).toBe(button);
    expect(sidebar().expanded).toBe(false);
    expect(view.find('aside').exists()).toBe(false);

    sidebar().invoke('title');
    await nextTick();
    expect(view.get<HTMLInputElement>('aside input').element.value).toBe('保留筛选');
    expect(view.get<HTMLElement>('aside .doc-list').element.scrollTop).toBe(35);
    expect(document.activeElement).toBe(view.get('aside input').element);

    commands()
      .find(({ id }) => id === 'file.document-new')!
      .invoke('menu');
    commands()
      .find(({ id }) => id === 'file.document-open')!
      .invoke('menu');
    commands()
      .find(({ id }) => id === 'file.document-json')!
      .invoke('menu');
    expect(create).toHaveBeenCalledOnce();
    expect(pick).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledExactlyOnceWith(view.get('header [aria-label="文件"]').element);
  } finally {
    view.unmount();
    frame.remove();
    windowCommands.hosted = false;
    windowCommands.register.mockClear();
  }
});
