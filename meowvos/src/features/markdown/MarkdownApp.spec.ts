import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { useFileCenter } from '@/features/file-center';
import { defaultT } from '@/i18n';
import type { WindowFiles } from '@/contracts/files';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import MarkdownApp from './MarkdownApp.vue';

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
    const read = vi.spyOn(disk, 'text').mockReturnValue(parsed);
    await click('markdown.reload');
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
