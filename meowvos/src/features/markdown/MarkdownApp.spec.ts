import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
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
