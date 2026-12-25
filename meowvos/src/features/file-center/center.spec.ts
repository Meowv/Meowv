import { afterEach, expect, it, vi } from 'vitest';
import { effectScope, shallowRef, ref } from 'vue';
import { flushPromises } from '@vue/test-utils';
import type { PreviewSource } from '@/contracts/files';
import type { WindowViewSource } from '@/contracts/windows';

import { clearToasts, toastItems } from '@/shared/composables/useToast';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { RecentFiles, mergeRecent, recentRecord, type RecentEntry } from '@/core/files/recent';
import { defaultT } from '@/i18n';
import { useFileCenter, type RegisteredHandler } from './center';

const source = { file: new File(['abc'], 'one.txt'), source: 'app' as const };
const scopes: ReturnType<typeof effectScope>[] = [];
const storage = new MemoryStorageAdapter();
function setup(
  preview: RegisteredHandler = {
    appId: 'app-preview',
    windowId: 'preview',
    prepare: async () => {},
  },
  userId: string | null = null,
) {
  const scope = effectScope();
  scopes.push(scope);
  const enabled = ref(true);
  const instances = shallowRef<WindowViewSource[]>([]);

  const previewed: PreviewSource[] = [];
  const scoped = new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId });
  const openFeature = vi.fn((featureId: string, payloadId?: string) => {
    const id = featureId;
    if (instances.value.some((item) => item.id === id)) return true;
    const instance = { id, featureId, payloadId, title: '', minimized: false };
    instances.value = [...instances.value, instance];
    const files = center.forWindow(instance);
    files?.receive((item) => previewed.push(item));
    return true;
  });
  const center = scope.run(() =>
    useFileCenter({
      preview,
      storage: scoped,
      interactive: () => enabled.value,
      t: defaultT,
      instances: () => instances.value,
      windows: { openFeature, openWindow: vi.fn(), closeWindow: vi.fn(), activateWindow: vi.fn() },
    }),
  )!;
  openFeature(preview.windowId);
  openFeature.mockClear();
  const port = center.forWindow(instances.value[0])!;
  return { instances, previewed, enabled, center, openFeature, port, scoped };
}
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
  clearToasts();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('does not intercept internal drags, app drop zones or blocked file opens', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { center, previewed, enabled } = setup();
  function drop(types: string[], zone = false) {
    const target = document.createElement('div');
    if (zone) target.dataset.windowHost = '';
    const preventDefault = vi.fn();
    center.drop({
      target,
      type: 'drop',
      dataTransfer: { types, files: [source.file] },
      preventDefault,
    } as unknown as DragEvent);
    return preventDefault;
  }
  expect(drop(['text/plain'])).not.toHaveBeenCalled();
  expect(drop(['Files'], true)).not.toHaveBeenCalled();
  enabled.value = false;
  expect(drop(['Files'])).toHaveBeenCalled();
  await flushPromises();
  expect(previewed).toHaveLength(0);
  enabled.value = true;
  drop(['Files']);
  await flushPromises();
  expect(previewed[0].file).toBe(source.file);
});
it.each(['NotFoundError', 'NotAllowedError'])(
  'keeps a failed handle out of automatic opening (%s) and treats the next pick as a new file',
  async (errorName) => {
    const row = recentRecord(
      {
        ...source,
        handle: {
          getFile: async () => {
            throw new DOMException('', errorName);
          },
        } as unknown as FileSystemFileHandle,
      },
      'reader',
    );
    const list = vi.spyOn(RecentFiles.prototype, 'list').mockResolvedValue([row]);
    const dropHandle = vi
      .spyOn(RecentFiles.prototype, 'discardHandle')
      .mockImplementation(async () => {
        list.mockResolvedValue([{ ...row, handle: undefined }]);
      });
    const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
    const replacement = new File(['new'], row.name, { lastModified: row.lastModified });
    const picker = vi.fn(async () => [{ getFile: async () => replacement }]);
    vi.stubGlobal('showOpenFilePicker', picker);
    const { port, previewed } = setup();
    const actions = port.recentFiles!;
    expect(await actions.list()).toMatchObject([{ id: row.id, canReopen: true }]);
    await expect(actions.open(row.id)).resolves.toBe('reselect');
    expect(dropHandle).toHaveBeenCalledOnce();
    expect(await actions.list()).toMatchObject([{ id: row.id, canReopen: false }]);
    await expect(actions.open(row.id)).resolves.toBe('reselect');
    expect(picker).not.toHaveBeenCalled();
    expect(previewed).toHaveLength(0);
    expect(toastItems.value[0]?.message).toContain('重新选择');
    await port.pick();
    expect(previewed[0]?.file).toBe(replacement);
    previewed[0].markReady();
    expect(remember).toHaveBeenCalledWith(
      expect.objectContaining({ file: replacement }),
      'app-preview',
      undefined,
    );
  },
);
function memoryRecent(initial: RecentEntry[]) {
  let rows = initial;
  const list = vi.spyOn(RecentFiles.prototype, 'list').mockImplementation(async () => [...rows]);
  const remove = vi
    .spyOn(RecentFiles.prototype, 'remove')
    .mockImplementation(async (match, check) => {
      check?.();
      const removed = rows.filter(match);
      rows = rows.filter((row) => !match(row));
      return removed;
    });
  const restore = vi
    .spyOn(RecentFiles.prototype, 'restore')
    .mockImplementation(async (removed, check) => {
      check?.();
      const merged = mergeRecent(rows, removed);
      rows = merged.rows;
      return merged.result;
    });
  return {
    list,
    remove,
    restore,
    rows: () => rows,
    set: (next: RecentEntry[]) => {
      rows = next;
    },
  };
}

it('makes no mutation from a closed menu or a stale entry, and allows retrying an unsuccessful undo', async () => {
  const row = recentRecord(source, 'reader');
  const db = memoryRecent([row]);
  const { center } = setup();
  const global = center.actions.recentFiles!;
  await global.list();
  db.set([{ ...row, stamp: 'newer' }]);
  expect((await global.remove(row.id)).count).toBe(0);
  expect(db.rows()).toHaveLength(1);
  await global.list();
  let beforeTransaction!: () => void;
  let release!: () => void;
  const reachedTransaction = new Promise<void>((resolve) => {
    beforeTransaction = resolve;
  });
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  db.remove.mockImplementationOnce(async (_, check) => {
    beforeTransaction();
    await wait;
    check?.();
    throw new Error('must not reach after guard');
  });
  let current = true;
  const pending = global.clear(() => current);
  await reachedTransaction;
  current = false;
  release();
  await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  expect(db.rows()).toHaveLength(1);
  db.remove.mockRejectedValueOnce(new Error('DB write rejected'));
  await expect(global.clear()).rejects.toThrow('DB write rejected');
  expect(db.rows()).toHaveLength(1);
  const change = await global.clear();
  expect(change.count).toBe(1);
  db.restore.mockRejectedValueOnce(new Error('DB restore rejected'));
  await expect(change.undo()).rejects.toThrow('DB restore rejected');
  expect(db.rows()).toEqual([]);
  await expect(change.undo()).resolves.toBe(1);

  await global.list();
  const obsolete = await global.clear();
  center.dispose();
  await expect(obsolete.undo()).rejects.toMatchObject({ code: 'scope' });
  expect(db.rows()).toEqual([]);
});

it('does not dispatch a delayed recent open after a menu change or a record refresh', async () => {
  let resolve!: (file: File) => void;
  const row = recentRecord(
    {
      ...source,
      handle: {
        getFile: () =>
          new Promise<File>((done) => {
            resolve = done;
          }),
      } as unknown as FileSystemFileHandle,
    },
    'reader',
  );
  const db = memoryRecent([row]);
  const { center, previewed } = setup();
  const global = center.actions.recentFiles!;
  await global.list();
  let current = true;
  const first = global.open(row.id, () => current);
  await flushPromises();
  current = false;
  resolve(source.file);
  expect(await first).toBe('cancelled');
  expect(previewed).toHaveLength(0);
  current = true;
  const next = global.open(row.id, () => current);
  await flushPromises();
  db.set([{ ...row, stamp: 'from-other-tab' }]);
  resolve(source.file);
  expect(await next).toBe('cancelled');
});

it('discards late recent reads after disposal', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { center, previewed } = setup();
  center.drop({
    type: 'drop',
    dataTransfer: { types: ['Files'], files: [source.file] },
    preventDefault: vi.fn(),
  } as unknown as DragEvent);
  await flushPromises();
  expect(previewed[0].file).toBe(source.file);
  let resolve!: (value: ReturnType<typeof recentRecord>[]) => void;
  vi.spyOn(RecentFiles.prototype, 'list').mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = center.actions.recentFiles!.list();
  center.dispose();
  resolve([recentRecord(source, 'reader')]);
  await expect(pending).rejects.toMatchObject({ code: 'scope' });

  expect(previewed[0].signal.aborted).toBe(true);
});

const picture = {
  file: new File(['fixture only'], 'photo.png', { type: 'image/png' }),
  source: 'app' as const,
};

async function desktopDrop(center: ReturnType<typeof setup>['center'], file: File) {
  center.drop({
    type: 'drop',
    dataTransfer: { types: ['Files'], files: [file] },
    preventDefault: vi.fn(),
  } as unknown as DragEvent);
  await flushPromises();
}
it('opens Markdown immediately in Preview from the desktop', async () => {
  const { center, previewed } = setup();
  const file = new File(['# hello'], 'note.md', { type: 'text/plain' });
  await desktopDrop(center, file);
  expect(previewed[0]?.file).toBe(file);
});

it('hands unresolved local files to the preview as only a File and grants no save rights', async () => {
  const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, previewed, instances, center } = setup();
  await desktopDrop(center, picture.file);
  const previewedFile = previewed[0]!;
  expect(previewedFile.file).toBe(picture.file);
  expect(previewedFile).not.toHaveProperty('handle');
  expect(previewedFile).not.toHaveProperty('scopeKey');
  expect(remember).not.toHaveBeenCalled();
  const receiver = center.forWindow(instances.value.find(({ id }) => id === 'preview')!)!;
  expect(receiver).not.toHaveProperty('saveAs');
  expect(port).not.toHaveProperty('save');
  previewedFile.markReady();
  previewedFile.markReady();
  expect(remember).toHaveBeenCalledExactlyOnceWith(
    { ...picture, source: 'drop' },
    'app-preview',
    undefined,
  );
  await desktopDrop(center, new File([], 'notes.docx'));
  expect(remember).toHaveBeenCalledTimes(1); // 信息页没有调用实际内容就绪。
  instances.value = instances.value.filter(({ id }) => id !== 'preview');
  expect(previewed[1]?.signal.aborted).toBe(true);
  previewed[1]?.markReady();
  expect(remember).toHaveBeenCalledTimes(1);
});

it('groups a desktop batch into one preview window and caps queued preview files at twenty', async () => {
  const { center, previewed, openFeature } = setup(undefined, 'preview-batch');
  const files = Array.from({ length: 22 }, (_, index) => new File([], `photo-${index}.png`));
  center.drop({
    type: 'drop',
    target: document.createElement('main'),
    dataTransfer: { types: ['Files'], files },
    preventDefault: vi.fn(),
  } as unknown as DragEvent);
  await flushPromises();
  expect(previewed.map(({ file }) => file)).toEqual(files.slice(0, 20));
  expect(new Set(previewed.map(({ batchKey }) => batchKey)).size).toBe(1);
  expect(previewed[0]?.batchKey).toBeTruthy();
  expect(openFeature.mock.calls.filter(([windowId]) => windowId === 'preview')).toHaveLength(1);
  expect(
    toastItems.value.some(({ message }) => message.includes(defaultT('files.previewLimit'))),
  ).toBe(true);
});

it('discards a delayed preview when a newer selection has already opened', async () => {
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prepare = vi.fn().mockReturnValueOnce(delayed).mockResolvedValue(undefined);
  const { center, previewed } = setup({ appId: 'app-preview', windowId: 'preview', prepare });
  await desktopDrop(center, picture.file);
  await desktopDrop(center, new File([], 'next.png'));
  release();
  await flushPromises();
  expect(previewed.map((item) => item.file.name)).toEqual(['next.png']);
});

it('opens PDF and TXT in Preview when no dedicated app is registered', async () => {
  const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { center, previewed } = setup();
  for (const ext of ['PDF', 'txt']) {
    const input = { ...source, file: new File(['x'], 'sample.' + ext) };
    await desktopDrop(center, input.file);
    const item = previewed.at(-1)!;
    expect(item.file).toBe(input.file);
    item.markReady();
    expect(remember).toHaveBeenCalledWith(
      expect.objectContaining({ file: input.file }),
      'app-preview',
      undefined,
    );
  }
});

it('opens an exported tool file in the preview without a write handle', async () => {
  const { center, previewed } = setup();
  const file = new File(['test'], 'copy.txt', { type: 'text/plain' });
  await center.openPreview(file);
  expect(previewed).toHaveLength(1);
  expect(previewed[0].file).toBe(file);
  expect(previewed[0]).not.toHaveProperty('handle');
});
