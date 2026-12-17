import { afterEach, expect, it, vi } from 'vitest';
import { effectScope, shallowRef, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import type { WindowViewSource } from '@/contracts/windows';
import { FileFailure, type FileSession } from '@/domain/file';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { RecentFiles, recentRecord } from '@/core/files/recent';
import { defaultT } from '@/i18n';
import { useFileCenter, type RegisteredHandler } from './center';
import FileCenterDialog from './FileCenterDialog.vue';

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
) {
  const scope = effectScope();
  scopes.push(scope);
  const enabled = ref(true);
  const instances = shallowRef<WindowViewSource[]>([]);
  const seen: FileSession[] = [];
  const scoped = new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId });
  const openFeature = vi.fn((featureId: string, payloadId?: string) => {
    const id = handlers.find((h) => h.windowId === featureId)?.instanceId?.(payloadId) ?? featureId;
    if (instances.value.some((item) => item.id === id)) return true;
    const instance = { id, featureId, payloadId, title: '', minimized: false };
    instances.value = [...instances.value, instance];
    center.forWindow(instance)?.receive((session) => {
      seen.push(session);
      const failure = rejectFile?.(session.file);
      if (failure) throw failure;
    });
    return true;
  });
  const center = scope.run(() =>
    useFileCenter({
      handlers,
      storage: scoped,
      interactive: () => enabled.value,
      t: defaultT,
      instances: () => instances.value,
      windows: { openFeature, openWindow: vi.fn(), closeWindow: vi.fn(), activateWindow: vi.fn() },
    }),
  )!;
  openFeature(handlers[0].windowId);
  const port = center.forWindow(instances.value[0])!;
  return { instances, seen, enabled, center, openFeature, port, scoped };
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
it('offers re-selection after a missing handle and refuses a different file', async () => {
  const row = recentRecord(
    {
      ...source,
      handle: {
        getFile: async () => {
          throw new DOMException('', 'NotFoundError');
        },
      } as unknown as FileSystemFileHandle,
    },
    'reader',
  );
  vi.spyOn(RecentFiles.prototype, 'list').mockResolvedValue([row]);
  const { center, seen } = setup();
  center.actions.recent();
  await flushPromises();
  await center.reopen(row);
  const state = center.dialog.value;
  if (state?.kind !== 'recent') throw new Error('missing recent list');
  expect(state.rows[0].handle).toBeUndefined();
  vi.stubGlobal('showOpenFilePicker', async () => [
    { getFile: async () => new File([], 'one.txt') },
  ]);
  await center.reopen(state.rows[0]);
  expect(seen).toHaveLength(0);
});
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

it('filters recent rows and requires a second click to clear', async () => {
  const rows = [
    recentRecord(source, 'reader'),
    recentRecord({ ...source, file: new File([], 'two.txt') }, 'reader'),
  ];
  const wrapper = mount(FileCenterDialog, {
    props: { t: defaultT, state: { kind: 'recent', loading: false, rows } },
  });
  try {
    await wrapper.get('input').setValue('TWO');
    expect(wrapper.findAll('li')).toHaveLength(1);
    const clear = () =>
      wrapper
        .findAll('button')
        .find((b) => b.text() === defaultT('files.clear'))!
        .trigger('click');
    await clear();
    expect(wrapper.emitted('remove')).toBeUndefined();
    await clear();
    expect(wrapper.emitted('remove')).toHaveLength(1);
    await wrapper.setProps({ state: { kind: 'recent', loading: false, rows: [] } });
    expect(wrapper.text()).toContain(defaultT('files.empty'));
  } finally {
    wrapper.unmount();
  }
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
  center.actions.recent();
  center.dispose();
  resolve([recentRecord(source, 'reader')]);
  await flushPromises();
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
