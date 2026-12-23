import { afterEach, expect, it, vi } from 'vitest';
import { effectScope, shallowRef, ref } from 'vue';
import { flushPromises } from '@vue/test-utils';
import type { PreviewSource } from '@/contracts/files';
import type { WindowViewSource } from '@/contracts/windows';
import { FileFailure, type FileHandler, type FileSession } from '@/domain/file';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { RecentFiles, mergeRecent, recentRecord, type RecentEntry } from '@/core/files/recent';
import { defaultT } from '@/i18n';
import { useFileCenter, type RegisteredHandler } from './center';

const reader: RegisteredHandler = {
  appId: 'reader',
  windowId: 'read',
  operations: ['read'],
  extensions: ['txt'],
  prepare: async () => {},
};
const editor: RegisteredHandler = {
  appId: 'editor',
  windowId: 'edit',
  operations: ['read', 'edit'],
  extensions: ['txt'],
  prepare: async () => {},
};
const source = { file: new File(['abc'], 'one.txt'), source: 'app' as const };
const scopes: ReturnType<typeof effectScope>[] = [];
const storage = new MemoryStorageAdapter();
function setup(
  handlers = [reader, editor],
  userId: string | null = null,
  rejectFile?: (file: File) => FileFailure | undefined,
  unavailable: readonly FileHandler[] = [],
) {
  const scope = effectScope();
  scopes.push(scope);
  const enabled = ref(true);
  const instances = shallowRef<WindowViewSource[]>([]);
  const seen: FileSession[] = [];
  const previewed: PreviewSource[] = [];
  const scoped = new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId });
  const openFeature = vi.fn((featureId: string, payloadId?: string) => {
    const id = handlers.find((h) => h.windowId === featureId)?.instanceId?.(payloadId) ?? featureId;
    if (instances.value.some((item) => item.id === id)) return true;
    const instance = { id, featureId, payloadId, title: '', minimized: false };
    instances.value = [...instances.value, instance];
    const files = center.forWindow(instance);
    if (files?.preview)
      files.preview.receive((preview) => {
        previewed.push(preview);
      });
    else
      files?.receive((session) => {
        seen.push(session);
        const failure = rejectFile?.(session.file);
        if (failure) throw failure;
      });
    return true;
  });
  const center = scope.run(() =>
    useFileCenter({
      handlers,
      unavailable,
      storage: scoped,
      interactive: () => enabled.value,
      t: defaultT,
      instances: () => instances.value,
      windows: { openFeature, openWindow: vi.fn(), closeWindow: vi.fn(), activateWindow: vi.fn() },
    }),
  )!;
  openFeature(handlers[0].windowId);
  const port = center.forWindow(instances.value[0])!;
  return { instances, seen, previewed, enabled, center, openFeature, port, scoped };
}
afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
  clearToasts();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('delivers two files into a running singleton, checks owner and invalidates the old instance', async () => {
  const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, seen, instances, openFeature, center } = setup();
  await Promise.all([port.open(source), port.open({ ...source, file: new File([], 'two.txt') })]);
  expect(seen.map((s) => s.file.name)).toEqual(['one.txt', 'two.txt']);
  expect(instances.value).toHaveLength(1);
  expect(JSON.stringify(instances.value)).not.toContain('one.txt');
  expect(remember).toHaveBeenCalledTimes(2);
  openFeature('edit');
  const other = center.forWindow(instances.value[1])!;
  await expect(other.save(seen[0], new Blob())).rejects.toMatchObject({ code: 'expired' });
  instances.value = instances.value.slice(1);
  expect(seen[0].signal.aborted).toBe(true);
  await expect(port.open(source)).rejects.toMatchObject({ code: 'scope' });
});

it('separates document IDs from session IDs and releases unmounted windows', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, seen, instances } = setup([{ ...editor, instanceId: (id) => 'doc-' + id }]);
  await Promise.all([port.open(source), port.open(source)]);
  expect(new Set(seen.map((s) => s.instanceId)).size).toBe(2);
  for (const session of seen) {
    const instance = instances.value.find((i) => i.id === session.instanceId)!;
    expect(instance.id).toBe('doc-' + instance.payloadId);
    expect(instance.payloadId).not.toBe(session.id);
  }
  instances.value = [];
  expect(seen.every((s) => s.signal.aborted)).toBe(true);
});

it('keeps a failed load or a late response out of a new account', async () => {
  const prepare = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockImplementationOnce(() => new Promise(() => {}));
  const { port, center, seen } = setup([{ ...reader, prepare }]);
  await expect(port.open(source)).rejects.toMatchObject({ code: 'load' });
  const pending = port.open(source);
  await flushPromises();
  center.dispose();
  await expect(pending).rejects.toMatchObject({ code: 'scope' });
  expect(seen).toHaveLength(0);
});
it('uses a scoped default, allows a one-off override and cancels the chooser on lock', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { center, port, scoped, seen, enabled } = setup(undefined, 'A');
  const pick = port.openWith(source);
  await flushPromises();
  const state = center.dialog.value;
  if (state?.kind !== 'choose') throw new Error('missing chooser');
  state.finish('editor', true);
  await pick;
  expect(seen[0].appId).toBe('editor');
  expect(await scoped.get('file-default:.txt')).toBe('editor');
  expect(await setup(undefined, 'B').scoped.get('file-default:.txt')).toBeNull();
  expect(await setup().scoped.get('file-default:.txt')).toBeNull();
  const again = port.openWith(source);
  await flushPromises();
  enabled.value = false;
  await expect(again).rejects.toMatchObject({ code: 'cancelled' });
  expect(center.dialog.value).toBeUndefined();
});

it('does not intercept internal drags, app drop zones or blocked file opens', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { center, seen, enabled } = setup([reader]);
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
  expect(seen).toHaveLength(0);
  enabled.value = true;
  drop(['Files']);
  await flushPromises();
  expect(seen[0].source).toBe('drop');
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
    const { port, seen } = setup();
    const actions = port.recentFiles!;
    expect(await actions.list()).toMatchObject([{ id: row.id, canReopen: true }]);
    await expect(actions.open(row.id)).resolves.toBe('reselect');
    expect(dropHandle).toHaveBeenCalledOnce();
    expect(await actions.list()).toMatchObject([{ id: row.id, canReopen: false }]);
    await expect(actions.open(row.id)).resolves.toBe('reselect');
    expect(picker).not.toHaveBeenCalled();
    expect(seen).toHaveLength(0);
    expect(toastItems.value[0]?.message).toContain('重新选择');
    await port.pick();
    expect(seen[0]?.file).toBe(replacement);
    expect(remember).toHaveBeenCalledWith(
      expect.objectContaining({ file: replacement }),
      'reader',
      undefined,
    );
  },
);
it('keeps the draft when cancelling a conflict, reloads explicitly and tracks the saved version', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, center, seen } = setup([editor]);
  let disk = new File(['external'], 'one.txt');
  const write = vi.fn();
  const handle = {
    getFile: async () => disk,
    createWritable: async () => ({
      write,
      close: async () => {
        disk = new File(['saved'], 'one.txt');
      },
    }),
  } as unknown as FileSystemFileHandle;
  await port.open({ ...source, handle });
  const save = () => port.save(seen[0], new Blob(['draft']));
  const conflict = save();
  await flushPromises();
  expect(center.dialog.value?.kind).toBe('conflict');
  center.close();
  await expect(conflict).rejects.toMatchObject({ code: 'cancelled' });
  expect(write).not.toHaveBeenCalled();
  const candidate = await port.readRevision(seen[0]);
  expect(candidate.file).toBe(disk);
  expect(() =>
    candidate.acceptRevision(() => {
      throw new Error('replacement failed');
    }),
  ).toThrow('replacement failed');
  const retry = save();
  await flushPromises();
  expect(center.dialog.value?.kind).toBe('conflict');
  center.close();
  await expect(retry).rejects.toMatchObject({ code: 'cancelled' });
  expect(write).not.toHaveBeenCalled();

  const fresh = await port.readRevision(seen[0]);
  fresh.acceptRevision(() => {});
  await save();
  const replace = vi.fn(() => undefined);
  expect(() => candidate.acceptRevision(replace)).toThrow('conflict');
  expect(replace).not.toHaveBeenCalled();
  await save();
  expect(write).toHaveBeenCalledTimes(2);
});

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

it('shows the whole App history and uses the same filter for clear', async () => {
  const all = Array.from({ length: 9 }, (_, n) =>
    recentRecord({ ...source, file: new File(['a'], `read-${n}.txt`) }, 'reader'),
  );
  const other = recentRecord(source, 'editor');
  const notSupported = recentRecord({ ...source, file: new File(['a'], 'wrong.pdf') }, 'reader');
  const legacy = recentRecord({ ...source, file: new File(['a'], 'legacy.txt') }, '');
  const db = memoryRecent([...all, other, notSupported, legacy]);
  const { port, center, instances, seen } = setup();
  const global = center.actions.recentFiles!;
  const app = port.recentFiles!;
  const first = await app.list();
  expect(first.map(({ id }) => id)).toEqual([...all.map(({ id }) => id), legacy.id]);
  expect(first.every((item) => item.appId === 'reader' || item.appId === '')).toBe(true);
  expect(first[0]).not.toHaveProperty('handle');
  // 菜单打开后、点击清除前新增的记录也属于清除范围。
  const beforeClick = recentRecord(
    { ...source, file: new File(['b'], 'before-clear.txt') },
    'reader',
  );
  db.set([...db.rows(), beforeClick]);
  const snapshot = db.rows();
  // 模拟另一标签页在清除读到快照后重新打开一条记录并打开新文件。
  const refreshed = { ...all[0]!, stamp: 'fresh', lastOpenedAt: Date.now() + 1 };
  const fresh = recentRecord({ ...source, file: new File(['x'], 'new.txt') }, 'reader');
  db.list.mockImplementationOnce(async () => {
    db.set([refreshed, fresh, ...snapshot.slice(1)]);
    return snapshot;
  });
  expect(global.revision).toBe(0);
  const change = await app.clear();
  expect(global.revision).toBe(1);
  expect(change.count).toBe(10);
  expect(db.rows()).toEqual([refreshed, fresh, other, notSupported]);
  expect(await app.list()).toMatchObject([{ id: refreshed.id }, { id: fresh.id }]);
  expect(seen).toEqual([]);
  instances.value = [];
  // 同帐号下能撤销，原窗口已关闭也不恢复或替换正在打开的文档。
  expect(await change.undo()).toBe(10);
  expect(global.revision).toBe(2);
  expect(db.rows()).toContain(refreshed);
  expect(db.rows()).toContain(fresh);
  expect(db.rows().filter(({ id }) => id === refreshed.id)).toHaveLength(1);
  expect(await change.undo()).toBe(0);
  const globalChange = await global.clear();
  expect(globalChange.count).toBe(14);
  expect(await global.list()).toEqual([]);
});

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
  const { center, seen } = setup();
  const global = center.actions.recentFiles!;
  await global.list();
  let current = true;
  const first = global.open(row.id, () => current);
  await flushPromises();
  current = false;
  resolve(source.file);
  expect(await first).toBe('cancelled');
  expect(seen).toHaveLength(0);
  current = true;
  const next = global.open(row.id, () => current);
  await flushPromises();
  db.set([{ ...row, stamp: 'from-other-tab' }]);
  resolve(source.file);
  expect(await next).toBe('cancelled');
  expect(seen).toHaveLength(0);
});

it('applies the remembered default on the next desktop drop and discards late recent reads', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { center, scoped, seen } = setup(undefined, 'remembered');
  await scoped.set('file-default:.txt', 'editor');
  center.drop({
    type: 'drop',
    dataTransfer: { types: ['Files'], files: [source.file] },
    preventDefault: vi.fn(),
  } as unknown as DragEvent);
  await flushPromises();
  expect(seen[0].appId).toBe('editor');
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
  expect(center.dialog.value).toBeUndefined();
  expect(seen[0].signal.aborted).toBe(true);
});

it('suppresses only already presented single-file errors and keeps batch summaries', async () => {
  const { center } = setup([reader], null, () => new FileFailure('read', true));
  function drop(files: File[]) {
    center.drop({
      target: document.createElement('div'),
      type: 'drop',
      dataTransfer: { types: ['Files'], files },
      preventDefault: vi.fn(),
    } as unknown as DragEvent);
  }
  drop([source.file]);
  await flushPromises();
  expect(toastItems.value).toHaveLength(0);
  drop([source.file, new File(['new'], 'two.txt')]);
  await flushPromises();
  expect(toastItems.value.map((t) => t.message)).toEqual([
    defaultT('files.failed', { count: 2, message: defaultT('files.read') }),
  ]);
  clearToasts();
  drop([new File(['missing'], 'unknown.abc')]);
  await flushPromises();
  expect(toastItems.value.map((t) => t.message)).toEqual([defaultT('files.unsupported')]);
});

const fallback: RegisteredHandler = {
  appId: 'app-preview',
  windowId: 'preview',
  role: 'preview',
  extensions: [],
  operations: ['read'],
  prepare: async () => {},
};
const picture = {
  file: new File(['fixture only'], 'photo.png', { type: 'image/png' }),
  source: 'app' as const,
};

it('uses the real default before the fallback, with no extra chooser', async () => {
  const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, scoped, seen, previewed, center } = setup(
    [reader, editor, fallback],
    'preview-default',
  );
  await scoped.set('file-default:.txt', 'editor');
  await port.openWith(source, 'prefer');
  expect(seen.map(({ appId }) => appId)).toEqual(['editor']);
  expect(center.dialog.value).toBeUndefined();
  expect(previewed).toHaveLength(0);
  expect(remember).toHaveBeenCalledTimes(1);
});

it('hands unresolved local files to the preview as only a File and grants no save rights', async () => {
  const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, seen, previewed, instances, center } = setup([reader, fallback], 'preview-only');
  const handle = { kind: 'file' } as FileSystemFileHandle;
  await port.openWith({ ...picture, handle }, 'prefer');
  expect(seen).toHaveLength(0);
  const previewedFile = previewed[0]!;
  expect(previewedFile.file).toBe(picture.file);
  expect(previewedFile).not.toHaveProperty('handle');
  expect(previewedFile).not.toHaveProperty('scopeKey');
  expect(remember).not.toHaveBeenCalled();
  const receiver = center.forWindow(instances.value.find(({ id }) => id === 'preview')!)!;
  expect(receiver.preview).not.toHaveProperty('saveAs');
  expect(() => receiver.saveAs(new Blob(), 'unwanted.png')).toThrow(FileFailure);
  previewedFile.markReady();
  previewedFile.markReady();
  expect(remember).toHaveBeenCalledExactlyOnceWith(
    { ...picture, handle },
    'app-preview',
    undefined,
  );
  await port.openWith({ ...picture, file: new File([], 'notes.docx') }, 'prefer');
  expect(remember).toHaveBeenCalledTimes(1); // 信息页没有调用实际内容就绪。
  instances.value = instances.value.filter(({ id }) => id !== 'preview');
  expect(previewed[1]?.signal.aborted).toBe(true);
  previewed[1]?.markReady();
  expect(remember).toHaveBeenCalledTimes(1);
});

it('explicit Open With offers read-only preview beside one dedicated handler but does not change defaults or history', async () => {
  const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, scoped, previewed, seen, center } = setup([reader, fallback], 'preview-once');
  await scoped.set('file-default:.txt', 'reader');
  const pending = port.openWith(source);
  await flushPromises();
  const dialog = center.dialog.value;
  if (dialog?.kind !== 'choose') throw new Error('missing chooser');
  expect(dialog.handlers.map(({ appId }) => appId)).toEqual(['reader', 'app-preview']);
  dialog.finish('app-preview', true);
  await pending;
  expect(seen).toHaveLength(0);
  previewed[0]!.markReady();
  expect(remember).not.toHaveBeenCalled();
  expect(await scoped.get('file-default:.txt')).toBe('reader');
  await previewed[0]?.dedicated?.open(() => false);
  expect(seen).toHaveLength(0);
  await previewed[0]?.dedicated?.open();
  expect(seen).toHaveLength(1);
  expect(seen[0]?.appId).toBe('reader');
});

it('does not reroute blocked, unmounted or failed dedicated opens into preview', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const loading = { ...reader, prepare: vi.fn().mockRejectedValue(new Error('load failure')) };
  const unavailable = [{ ...editor, extensions: ['docx'] }];
  const { port, previewed, center } = setup(
    [loading, fallback],
    'preview-blocked',
    undefined,
    unavailable,
  );
  await expect(port.openWith(source, 'prefer')).rejects.toMatchObject({ code: 'load' });
  const reserved = { file: new File([], 'private.docx'), source: 'app' as const };
  await expect(port.openWith(reserved, 'prefer')).rejects.toMatchObject({ code: 'unavailable' });
  await expect(port.openWith(reserved)).rejects.toMatchObject({ code: 'unavailable' });
  const pending = port.openWith(picture);
  await flushPromises();
  center.close();
  await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  expect(previewed).toHaveLength(0);
});

it('only offers fallback for a scoped mismatch and suppresses the stale action after the original window closes', async () => {
  const { port, instances, previewed } = setup([reader, fallback], 'preview-offer');
  await expect(port.open(picture)).rejects.toMatchObject({ code: 'unsupported', presented: true });
  expect(previewed).toHaveLength(0);
  expect(toastItems.value.at(-1)?.action?.label).toBe(defaultT('files.usePreview'));
  instances.value = [];
  toastItems.value.at(-1)?.action?.run();
  await flushPromises();
  expect(previewed).toHaveLength(0);
});

it('groups a desktop batch into one preview window and caps queued preview files at twenty', async () => {
  const { center, previewed, openFeature } = setup([reader, fallback], 'preview-batch');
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
  const { port, previewed } = setup([reader, { ...fallback, prepare }]);
  const first = port.openWith(picture, 'prefer');
  await flushPromises();
  await port.openWith({ ...picture, file: new File([], 'next.png') }, 'prefer');
  release();
  await expect(first).rejects.toMatchObject({ code: 'cancelled' });
  expect(previewed.map((item) => item.file.name)).toEqual(['next.png']);
});

it('serializes for the chosen suffix and rejects unrelated targets before writing', async () => {
  const { port } = setup([{ ...editor, extensions: ['mmd', 'mermaid.json'] }]);
  const write = vi.fn();
  const target = {
    name: 'chart.mermaid.json',
    createWritable: async () => ({ write, close: vi.fn() }),
    getFile: async () => new File([], target.name),
  };
  vi.stubGlobal('showSaveFilePicker', async () => target);
  const serialize = vi.fn(async (name: string) => new Blob([name]));
  await port.saveAs(serialize, 'chart.mmd');
  expect(serialize).toHaveBeenCalledWith('chart.mermaid.json');
  target.name = 'chart.json';
  await expect(port.saveAs(serialize, 'chart.mmd')).rejects.toMatchObject({ code: 'unsupported' });
  expect(write).toHaveBeenCalledOnce();
});

it('orders previews by drop time while still delivering delayed dedicated files', async () => {
  const { center, previewed, seen } = setup([reader, fallback]);
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const drop = (files: File[], delay?: Promise<void>) =>
    center.drop({
      type: 'drop',
      target: document.createElement('main'),
      preventDefault: vi.fn(),
      dataTransfer: {
        types: ['Files'],
        items: files.map((file) => ({
          kind: 'file',
          getAsFile: () => file,
          getAsFileSystemHandle: async () => {
            await delay;
            return { kind: 'file', getFile: async () => file };
          },
        })),
      },
    } as unknown as DragEvent);
  drop([picture.file, source.file], wait);
  drop([new File([], 'new.png')]);
  await flushPromises();
  release();
  await flushPromises();
  expect(previewed.map((entry) => entry.file.name)).toEqual(['new.png']);
  expect(seen.map((entry) => entry.file.name)).toEqual(['one.txt']);
});

it('defaults PDF and TXT to Preview, keeps explicit Books handoff and opens EPUB in Books', async () => {
  const remember = vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const books = {
    ...reader,
    appId: 'app-books',
    previewByDefault: ['pdf', 'txt'],
    extensions: ['pdf', 'txt', 'epub', 'cbz'],
  };
  const { port, previewed, seen } = setup([books, fallback]);
  for (const ext of ['PDF', 'txt']) {
    const input = { ...source, file: new File(['x'], 'sample.' + ext) };
    await port.openWith(input, 'prefer');
    const item = previewed.at(-1)!;
    expect(item.file).toBe(input.file);
    item.markReady();
    expect(remember).toHaveBeenCalledWith(input, 'app-preview', undefined);
    await item.dedicated!.open();
    expect(seen.at(-1)?.file).toBe(input.file);
  }
  for (const ext of ['epub', 'cbz']) {
    const input = { ...source, file: new File(['x'], 'sample.' + ext) };
    await port.openWith(input, 'prefer');
    expect(seen.at(-1)?.file).toBe(input.file);
  }
});

it('respects an explicit default reader for a preview-first extension', async () => {
  vi.spyOn(RecentFiles.prototype, 'remember').mockResolvedValue();
  const { port, scoped, seen, previewed } = setup(
    [{ ...reader, previewByDefault: ['txt'] }, fallback],
    'reader-default',
  );
  await scoped.set('file-default:.txt', 'reader');
  await port.openWith(source, 'prefer');
  expect(seen[0]?.appId).toBe('reader');
  expect(previewed).toHaveLength(0);
});
