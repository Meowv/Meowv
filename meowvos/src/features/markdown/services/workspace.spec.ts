import { afterEach, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import type { WindowFiles, FileReceiver } from '@/contracts/files';
import { renderMarkdown, resolveRelativeAssetPath } from './markdown';
import { createHtmlExport } from './export';
import { useDocuments } from './documents';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { scanWorkspace } from './file-system';
afterEach(() => vi.restoreAllMocks());
it('drops remote and unsafe markup and blocks workspace escapes', async () => {
  const text =
    '![remote](https://invalid.example/pixel)\n\n<img onerror=alert(1)>\n\n[x](javascript:alert(1))';
  const html = renderMarkdown(text);
  expect(html).not.toMatch(/<img[^>]+src|<script|href="javascript/i);
  expect(resolveRelativeAssetPath('a/b.md', '%2e%2e/../secret')).toBeNull();
  const fetch = vi.spyOn(globalThis, 'fetch');
  await createHtmlExport(html);
  expect(fetch).not.toHaveBeenCalled();
});
it('filters generated folders, stops scans and includes mdown and text', async () => {
  const directory = {
    name: 'test',
    queryPermission: async () => 'granted',
    requestPermission: vi.fn(),
    async *entries() {
      yield ['node_modules', { kind: 'directory' }];
      yield ['.git', { kind: 'directory' }];
      for (const name of ['a.mdown', 'b.txt', 'c.mkd'])
        yield [name, { kind: 'file', getFile: vi.fn() }];
    },
  } as unknown as FileSystemDirectoryHandle;
  expect((await scanWorkspace(directory)).documents).toHaveLength(3);
  await expect(scanWorkspace(directory, { signal: AbortSignal.abort() })).rejects.toBeTruthy();
});
it('keeps an edit made during save dirty and restores scoped drafts', async () => {
  const backend = new MemoryStorageAdapter();
  const target = (userId: string) =>
    new ScopedStorage(backend, { serverOrigin: 'https://example.test', userId });
  let receive!: FileReceiver;
  let docs!: ReturnType<typeof useDocuments>;
  const handle = {} as FileSystemFileHandle,
    file = new File(['Hello'], 'note.md');
  const files = {
    receive: (fn: FileReceiver) => {
      receive = fn;
      return () => {};
    },
    save: vi.fn(async () => ({ status: 'saved', file, handle })),
  } as unknown as WindowFiles;
  const open = (id: string) =>
    mount(
      defineComponent({
        setup() {
          docs = useDocuments(files, target(id), vi.fn());
          return () => h('div');
        },
      }),
    );
  const wrapper = open('A');
  await receive({ file, handle, signal: new AbortController().signal } as never);
  const tab = docs.active.value!;
  docs.change(tab, 'first');
  const pending = docs.save(tab);
  docs.change(tab, 'second');
  docs.create();
  await pending;
  expect(tab.dirty).toBe(true);
  expect(docs.active.value?.text).toBe('');
  wrapper.unmount();
  await flushPromises();
  const b = open('B');
  await flushPromises();
  expect(docs.drafts.value).toEqual([]);
  b.unmount();
  const a = open('A');
  await flushPromises();
  expect(docs.drafts.value[0]?.text).toBe('second');
  a.unmount();
});

it('can cancel a scan and retry it without overwriting a save made during indexing', async () => {
  const { useWorkspace } = await import('./workspace');
  let workspace!: ReturnType<typeof useWorkspace>;
  const wrapper = mount(
    defineComponent({
      setup() {
        workspace = useWorkspace();
        return () => h('div');
      },
    }),
  );
  let resolve!: (value: string) => void;
  const pending = new Promise<string>((done) => {
    resolve = done;
  });
  const directory = {
    name: 'work',
    queryPermission: async () => 'granted',
    requestPermission: vi.fn(),
    isSameEntry: async () => true,
    async *entries() {
      yield [
        'a.md',
        {
          kind: 'file',
          getFile: async () => ({
            size: 12,
            arrayBuffer: () => pending.then((text) => new TextEncoder().encode(text).buffer),
          }),
        },
      ];
    },
  } as unknown as FileSystemDirectoryHandle;
  await workspace.load(directory);
  workspace.stop();
  expect(workspace.indexing.value).toBe(false);
  expect(await workspace.load(directory)).toBe(true);
  await workspace.update('a.md', '---\ntags: [edited]\n---\nnew');
  resolve('old');
  await flushPromises();
  expect(workspace.tags.value).toEqual(['edited']);
  expect(workspace.documents.value[0].content).toContain('new');
  wrapper.unmount();
});
it('keeps the window open on draft failure unless explicitly discarded', async () => {
  const files = { receive: () => () => {} } as unknown as WindowFiles;
  let docs!: ReturnType<typeof useDocuments>;
  const wrapper = mount(
    defineComponent({
      setup() {
        docs = useDocuments(files, null, vi.fn());
        return () => h('div');
      },
    }),
  );
  const tab = docs.create();
  docs.change(tab, 'unsaved');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(true).mockReturnValueOnce(false);
  expect(await files.canClose?.()).toBe(false);
  expect(tab.dirty).toBe(true);
  confirm.mockReturnValue(true);
  expect(await files.canClose?.()).toBe(true);
  wrapper.unmount();
});

it('refuses to remove a source file changed during a move', async () => {
  const { moveEntry } = await import('./file-system');
  const initial = new File(['old'], 'a.md', { lastModified: 1 });
  const external = new File(['edited'], 'a.md', { lastModified: 2 });
  const source = {
    kind: 'file',
    getFile: vi.fn().mockResolvedValueOnce(initial).mockResolvedValue(external),
    isSameEntry: async () => true,
  };
  const permissions = { queryPermission: async () => 'granted', requestPermission: vi.fn() };
  const parent = {
    ...permissions,
    async *entries() {
      yield ['a.md', source];
    },
    removeEntry: vi.fn(),
  };
  const copy = { createWritable: async () => ({ write: async () => {}, close: async () => {} }) };
  const target = {
    ...permissions,
    getFileHandle: async (_: string, opts?: { create: boolean }) => {
      if (!opts?.create) throw new DOMException('Missing', 'NotFoundError');
      return copy;
    },
    removeEntry: vi.fn(),
  };
  await expect(moveEntry(parent as never, 'a.md', target as never)).rejects.toMatchObject({
    code: 'OPERATION_FAILED',
  });
  expect(parent.removeEntry).not.toHaveBeenCalled();
  expect(target.removeEntry).not.toHaveBeenCalled();
});

it('stops before reading directory entries after permission is revoked', async () => {
  const entries = vi.fn(async function* () {
    yield ['a.md', { kind: 'file', getFile: vi.fn() }];
  });
  const handle = {
    queryPermission: vi.fn().mockResolvedValueOnce('granted').mockResolvedValue('denied'),
    requestPermission: vi.fn().mockResolvedValue('denied'),
    entries,
  } as unknown as FileSystemDirectoryHandle;
  await scanWorkspace(handle);
  await expect(scanWorkspace(handle)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  expect(entries).toHaveBeenCalledTimes(1);
});

it('ignores a late file read after switching accounts', async () => {
  let receive!: FileReceiver;
  let docs!: ReturnType<typeof useDocuments>;
  const files = {
    receive: (fn: FileReceiver) => {
      receive = fn;
      return () => {};
    },
  } as unknown as WindowFiles;
  const view = mount(
    defineComponent({
      setup() {
        docs = useDocuments(files, null, vi.fn());
        return () => h('div');
      },
    }),
  );
  let finish!: (text: string) => void;
  const file = {
    name: 'first.md',
    size: 5,
    arrayBuffer: () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }).then((text) => new TextEncoder().encode(text).buffer),
  };
  const controller = new AbortController();
  const opening = receive({ file, signal: controller.signal } as never);
  controller.abort();
  view.unmount();
  finish('first');
  await expect(opening).rejects.toMatchObject({ code: 'scope' });
  expect(docs.tabs).toHaveLength(0);
});

it('detaches the previous handle if a written copy cannot be bound', async () => {
  let receive!: FileReceiver;
  const files = {
    receive(fn: FileReceiver) {
      receive = fn;
      return () => {};
    },
    saveAs: vi
      .fn()
      .mockResolvedValue({ status: 'saved', file: new File(['draft'], 'copy.md'), handle: {} }),
    open: vi.fn().mockRejectedValue(new Error('closed')),
  } as unknown as WindowFiles;
  let docs!: ReturnType<typeof useDocuments>;
  const wrapper = mount(
    defineComponent({
      setup() {
        docs = useDocuments(files, null, vi.fn());
        return () => h('div');
      },
    }),
  );
  try {
    await receive({
      file: new File(['old'], 'a.md'),
      handle: {},
      signal: new AbortController().signal,
    } as never);
    const tab = docs.active.value!;
    docs.change(tab, 'draft');
    await docs.save(tab, true);
    expect(tab.session).toBeUndefined();
    expect(tab.dirty).toBe(true);
    expect(tab.text).toBe('draft');
  } finally {
    wrapper.unmount();
  }
});

it('Markdown 自动写回合并输入，锁定取消等待，失败保留草稿并关闭写回', async () => {
  let docs!: ReturnType<typeof useDocuments>;
  const save = vi.fn().mockRejectedValue(new DOMException('permission', 'NotAllowedError'));
  const files = { save, receive: () => () => {} } as unknown as WindowFiles;
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://example.test',
    userId: null,
  });
  const wrapper = mount(
    defineComponent({
      setup() {
        docs = useDocuments(files, storage, vi.fn());
        return () => h('div');
      },
    }),
  );
  vi.useFakeTimers();
  try {
    const tab = docs.create();
    tab.session = { handle: { createWritable: vi.fn() } } as never;
    tab.autoDelay = 1000;
    docs.change(tab, 'a');
    tab.locked = true;
    docs.change(tab, 'b');
    await vi.advanceTimersByTimeAsync(1200);
    expect(tab.text).toBe('a');
    expect(save).not.toHaveBeenCalled();
    tab.locked = false;
    docs.change(tab, 'c');
    docs.change(tab, 'd');
    await vi.advanceTimersByTimeAsync(1200);
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][2]).toBe('automatic');
    expect(tab.autoDelay).toBeUndefined();
    expect(tab.dirty).toBe(true);
    expect(await storage.getJson('markdown-draft:' + tab.id)).toMatchObject({ text: 'd' });
  } finally {
    wrapper.unmount();
    vi.useRealTimers();
  }
});
