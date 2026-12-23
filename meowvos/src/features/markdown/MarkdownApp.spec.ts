import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { useFileCenter } from '@/features/file-center';
import { defaultT } from '@/i18n';
import type { WindowFiles, FileReceiver } from '@/contracts/files';
import { FileFailure, type FileSession } from '@/domain/file';
import { showToast } from '@/shared/composables/useToast';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { WINDOW_COMMAND_BIND, type WindowCommandProvider } from '@/shared/windows/commands';
import MarkdownApp from './MarkdownApp.vue';

vi.mock('@/shared/composables/useToast', async (original) => ({
  ...(await original<typeof import('@/shared/composables/useToast')>()),
  showToast: vi.fn(),
}));

it('keeps composition Enter and Save inside the IME and flushes a draft on hide', async () => {
  const files = { receive: () => () => {}, saveAs: vi.fn() } as unknown as WindowFiles;
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  const write = vi.spyOn(storage, 'setJson');
  const view = mount(MarkdownApp, {
    props: { files, visible: true },
    global: { provide: { [BOOT_RESULT_KEY as symbol]: { scopeStorage: { value: storage } } } },
  });
  try {
    await view.get('.welcome .primary').trigger('click');
    const editor = view.get('textarea');
    await editor.setValue('查找文字');
    await editor.trigger('keydown', { key: 's', ctrlKey: true, isComposing: true });
    expect(files.saveAs).not.toHaveBeenCalled();
    await editor.trigger('keydown', { key: 'f', ctrlKey: true });
    const find = view.get('input[placeholder="查找文档"]');
    await find.setValue('文字');
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    find.element.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    await find.trigger('keydown', { key: 'Enter' });
    expect((editor.element as HTMLTextAreaElement).selectionStart).toBe(2);
    await view.setProps({ visible: false });
    await flushPromises();
    expect(view.find('article').exists()).toBe(false);
    expect(write).toHaveBeenCalledWith(
      expect.stringMatching(/^markdown-draft:/),
      expect.objectContaining({ text: '查找文字' }),
    );
    await view.setProps({ visible: true });
    expect(view.get('textarea').element).toBe(editor.element);
    expect(view.find('article').exists()).toBe(true);
    expect(view.get('footer [role="status"]').text()).toBe('草稿已保存到此浏览器，未写入文件');
  } finally {
    view.unmount();
  }
});

it.each([
  ['invalid', 'draft'],
  ['edited', 'late edit'],
  ['accepted', 'new'],
])('only advances the disk baseline after applying a reload (%s)', async (scenario, expected) => {
  const scope = effectScope();
  const instance = { id: 'markdown', title: '', minimized: false };
  const center = scope.run(() =>
    useFileCenter({
      handlers: [
        {
          appId: 'markdown',
          windowId: 'markdown',
          extensions: ['md'],
          operations: ['read', 'edit'],
          prepare: async () => {},
        },
      ],
      windows: {
        openFeature: () => true,
        openWindow: vi.fn(),
        closeWindow: vi.fn(),
        activateWindow: vi.fn(),
      },
      instances: () => [instance],
      interactive: () => true,
      storage: null,
      t: defaultT,
    }),
  )!;
  const files = center.forWindow(instance)!;
  const view = mount(MarkdownApp, { props: { files, visible: true } });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    const original = new File(['old'], 'note.md', { lastModified: 1 });
    const disk = new File(['new'], 'note.md', { lastModified: 2 });
    const write = vi.fn();
    const handle = {
      getFile: async () => disk,
      createWritable: async () => ({ write, close: vi.fn() }),
    } as unknown as FileSystemFileHandle;
    await files.open({ file: original, handle, source: 'app' });
    const editor = view.get('textarea');
    await editor.setValue('draft');
    const click = async (label: string) => {
      await view
        .findAll('header button')
        .find((button) => button.text() === defaultT(label))!
        .trigger('click');
      await flushPromises();
    };
    let finish!: (text: string) => void;
    const parsed = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const read = vi
      .spyOn(disk, 'arrayBuffer')
      .mockReturnValue(parsed.then((text) => new TextEncoder().encode(text).buffer));
    await view.get('header [aria-label="更多文件操作"]').trigger('click');
    [...document.body.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find((button) => button.textContent?.trim() === defaultT('markdown.reload'))!
      .click();
    await flushPromises();
    expect(read).toHaveBeenCalledOnce();
    if (scenario === 'edited') await editor.setValue('late edit');
    finish(scenario === 'invalid' ? 'x\0y' : 'new');
    await flushPromises();
    expect(editor.element.value).toBe(expected);
    await click('documents.save');
    if (scenario === 'accepted') {
      expect(center.dialog.value).toBeUndefined();
      expect(write).toHaveBeenCalledOnce();
    } else {
      expect(center.dialog.value?.kind).toBe('conflict');
      expect(write).not.toHaveBeenCalled();
      center.close();
      await flushPromises();
    }
  } finally {
    confirm.mockRestore();
    view.unmount();
    scope.stop();
  }
});

it('distinguishes browser drafts, fallback downloads, Save As, and writes back', async () => {
  vi.stubGlobal('showSaveFilePicker', undefined);
  vi.mocked(showToast).mockClear();
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: 'test',
  });
  let receive!: FileReceiver;
  const file = new File(['version 1'], 'written.md');
  const handle = { createWritable: vi.fn() } as unknown as FileSystemFileHandle;
  const files: WindowFiles = {
    receive(callback) {
      receive = callback;
      return () => {};
    },
    pick: vi.fn(),
    drop: vi.fn(),
    openWith: vi.fn(),
    open: vi.fn(async (input) =>
      receive({
        ...input,
        id: 'new-session',
        createdAt: 0,
        scopeKey: 'test',
        appId: 'markdown',
        instanceId: 'markdown',
        signal: new AbortController().signal,
      } satisfies FileSession),
    ),
    save: vi.fn().mockResolvedValue({ status: 'saved', file, handle }),
    saveAs: vi
      .fn()
      .mockResolvedValueOnce({ status: 'download' })
      .mockResolvedValueOnce({ status: 'saved', file, handle }),
    readRevision: vi.fn(),
  };
  const view = mount(MarkdownApp, {
    props: { files, visible: true },
    global: { provide: { [BOOT_RESULT_KEY as symbol]: { scopeStorage: { value: storage } } } },
  });
  try {
    const status = () => view.get('footer [role="status"]').text();
    const click = async (label: string) => {
      await view
        .findAll('header button')
        .find((button) => button.text() === label)!
        .trigger('click');
      await flushPromises();
    };
    await view.get('.welcome .primary').trigger('click');
    const editor = view.get('textarea');
    await editor.setValue('version 1');
    expect(status()).toBe('有更改尚未写入文件');
    await click('下载副本');
    expect(files.open).not.toHaveBeenCalled();
    expect(files.save).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenLastCalledWith('已发起副本下载，不会改写原文件。');
    await view.setProps({ visible: false });
    await flushPromises();
    expect(status()).toBe('草稿已保存到此浏览器，未写入文件');

    vi.stubGlobal('showSaveFilePicker', vi.fn());
    await view.setProps({ visible: true });
    await editor.trigger('keydown', { key: 's', ctrlKey: true, shiftKey: true });
    await flushPromises();
    expect(files.open).toHaveBeenCalledOnce();
    expect(status()).toBe('已另存为文件「written.md」。');
    await editor.setValue('version 2');
    vi.mocked(files.save).mockRejectedValueOnce(new FileFailure('permission'));
    await click('保存到原文件');
    expect(status()).toBe('有更改尚未写入文件');
    expect(showToast).toHaveBeenLastCalledWith('文件访问未获授权，请重新选择文件。', {
      kind: 'warning',
    });
    await click('保存到原文件');
    expect(files.save).toHaveBeenCalledWith(expect.objectContaining({ handle }), expect.any(Blob));
    expect(status()).toBe('已写入原文件「written.md」。');
    expect((await storage.keys()).some((key) => key.includes('markdown-draft:'))).toBe(false);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it('does not format preview selections and requires an explicit source target in split view', async () => {
  const files = { receive: () => () => {}, saveAs: vi.fn() } as unknown as WindowFiles;
  const view = mount(MarkdownApp, { attachTo: document.body, props: { files, visible: true } });
  try {
    await view.get('.welcome .primary').trigger('click');
    const source = view.get('textarea');
    const text = '# 日志\n\n## 重复标题\n\n## 重复标题\n';
    const second = text.lastIndexOf('重复标题');
    await source.setValue(text);
    source.element.focus();
    source.element.setSelectionRange(0, 3, 'backward');
    const clickMode = async (mode: string) => {
      await view
        .findAll('.document .editor-toolbar button')
        .find((button) => button.attributes('aria-label') === mode)!
        .trigger('click');
      await flushPromises();
    };
    const tools = () => view.findAll<HTMLButtonElement>('.document .format-tools button');
    const verifySource = () => {
      expect(source.element.value).toBe(text);
      expect(source.element.selectionStart).toBe(0);
      expect(source.element.selectionEnd).toBe(3);
      expect(source.element.selectionDirection).toBe('backward');
      expect(files.saveAs).not.toHaveBeenCalled();
    };
    const selectPreview = async (i: number) => {
      await vi.waitFor(() => expect(view.findAll('article h2')).toHaveLength(2));
      const headings = view.findAll('article h2');
      const article = view.get('article').element;
      const selection = article.ownerDocument.getSelection()!;
      const range = article.ownerDocument.createRange();
      range.selectNodeContents(headings[i]!.element);
      selection.removeAllRanges();
      selection.addRange(range);
      expect(selection.toString()).toBe('重复标题');
      return { selection, article };
    };

    await clickMode('预览');
    expect(tools()).toHaveLength(0);
    const { article } = await selectPreview(1);
    article.focus();
    await view.get('article').trigger('keydown', { key: 'b', ctrlKey: true });
    verifySource();

    await clickMode('分栏');
    expect(document.activeElement).toBe(source.element);
    verifySource();
    for (const index of [0, 1]) {
      const { selection } = await selectPreview(index);
      // selectionchange 尚未送达时，命令本身也必须拒绝预览选区。
      for (const button of tools()) await button.trigger('click');
      verifySource();
      document.dispatchEvent(new Event('selectionchange'));
      await flushPromises();
      expect(tools().length).toBeGreaterThan(0);
      expect(tools().every((button) => button.element.disabled)).toBe(true);
      expect(view.get('.bar [role="status"]').text()).toContain('源码');

      selection.removeAllRanges();
      document.dispatchEvent(new Event('selectionchange'));
      await flushPromises();
      expect(tools().every((button) => button.element.disabled)).toBe(true);
      await source.trigger('pointerdown');
      expect(tools().every((button) => !button.element.disabled)).toBe(true);
    }
    source.element.setSelectionRange(second, second + '重复标题'.length, 'backward');
    await tools()
      .find((button) => button.attributes('aria-label') === '粗体')!
      .trigger('click');
    expect(source.element.value).toBe(text.slice(0, second) + '**重复标题**\n');
    expect(source.element.selectionDirection).toBe('backward');
    expect(source.element.selectionStart).toBe(second + 2);
    expect(document.activeElement).toBe(source.element);
  } finally {
    document.getSelection()?.removeAllRanges();
    view.unmount();
  }
});

it('registers the same file-area toggle with the frame and closes its narrow drawer before the window', async () => {
  vi.stubGlobal('innerWidth', 390);
  const frame = document.createElement('div');
  frame.dataset.windowFrame = '';
  const trigger = document.createElement('button');
  trigger.dataset.windowCommand = 'view.toggle-sidebar';
  frame.append(trigger);
  document.body.append(frame);
  const files = { receive: () => () => {}, saveAs: vi.fn() } as unknown as WindowFiles;
  let bindings!: WindowCommandProvider;
  const view = mount(MarkdownApp, {
    attachTo: frame,
    props: { files, visible: true },
    global: {
      provide: {
        [WINDOW_COMMAND_BIND as symbol]: (provider: WindowCommandProvider) => {
          bindings = provider;
          return () => {};
        },
      },
    },
  });
  try {
    await view.get('.welcome .primary').trigger('click');
    const source = view.get('textarea').element;
    await view.get('textarea').setValue('保持原源码选区');
    source.setSelectionRange(1, 4, 'backward');
    expect(bindings.title?.()).toBe('未命名.md');
    expect(view.find('.file-toolbar [aria-expanded][aria-label="侧边栏"]').exists()).toBe(false);
    const toggle = () => bindings.entries().find((entry) => entry.id === 'view.toggle-sidebar')!;
    expect(toggle()).toMatchObject({ label: '显示文件区', placement: 'leading', expanded: false });
    toggle().invoke('menu');
    await flushPromises();
    const aside = view.get('.drawer-panel');
    expect(toggle()).toMatchObject({ label: '隐藏文件区', controls: aside.attributes('id') });
    expect(view.get('main').attributes('inert')).toBeDefined();
    trigger.focus();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    trigger.dispatchEvent(escape);
    await flushPromises();
    expect(escape.defaultPrevented).toBe(true);
    expect(view.find('.drawer-panel').exists()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    expect([source.selectionStart, source.selectionEnd, source.selectionDirection]).toEqual([
      1,
      4,
      'backward',
    ]);
  } finally {
    view.unmount();
    frame.remove();
    vi.unstubAllGlobals();
  }
});
