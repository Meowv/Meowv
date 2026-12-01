import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/features/desktop/stores/settings';
import LocalWallpaperFolder from './LocalWallpaperFolder.vue';
import {
  listWallpaperFiles,
  readWallpaperFolder,
  saveWallpaperFolder,
  type WallpaperDirectory,
} from './localWallpaperFolder';
import { canDisplayWallpaper } from './wallpaper';
import { clearToasts, toastItems } from '@/shared/composables/useToast';

vi.mock('./localWallpaperFolder', async (original) => ({
  ...(await original<object>()),
  readWallpaperFolder: vi.fn(),
  saveWallpaperFolder: vi.fn(),
}));
vi.mock('./wallpaper', () => ({ canDisplayWallpaper: vi.fn() }));

const wrappers: ReturnType<typeof mount>[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  setActivePinia(createPinia());
  useSettingsStore().restoreStorage(null, null);
  vi.mocked(readWallpaperFolder).mockResolvedValue(null);
  vi.mocked(canDisplayWallpaper).mockResolvedValue(true);
  vi.stubGlobal('showDirectoryPicker', undefined);
  let nextUrl = 0;
  URL.createObjectURL = vi.fn(() => `blob:folder-${++nextUrl}`);
  URL.revokeObjectURL = vi.fn();
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  clearToasts();
});

function directory(count: number): WallpaperDirectory {
  const files = Array.from({ length: count }, (_, index) => ({
    kind: 'file' as const,
    name: `${count - index}.png`,
    getFile: vi.fn(async () => new File(['image'], `${count - index}.png`, { type: 'image/png' })),
  }));
  return {
    name: 'Pictures',
    async *values() {
      yield* files;
    },
    queryPermission: vi.fn(async () => 'granted' as const),
    requestPermission: vi.fn(async () => 'granted' as const),
  };
}

async function show() {
  const wrapper = mount(LocalWallpaperFolder, {
    props: { storageKey: 'account-a:folder', disabled: false },
  });
  wrappers.push(wrapper);
  await flushPromises();
  return wrapper;
}

it('browses a saved folder in sorted pages and releases object URLs', async () => {
  const saved = directory(31);
  vi.mocked(readWallpaperFolder).mockResolvedValue(saved);
  const wrapper = await show();
  expect(wrapper.findAll('[data-folder-image]')).toHaveLength(30);
  expect(wrapper.get('[data-folder-image]').attributes('aria-label')).toBe('1.png');
  expect(URL.createObjectURL).toHaveBeenCalledTimes(30);
  await wrapper.get('[data-folder-next]').trigger('click');
  await flushPromises();
  expect(wrapper.findAll('[data-folder-image]')).toHaveLength(1);
  expect(wrapper.get('[data-folder-image]').attributes('aria-label')).toBe('31.png');
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(30);
  wrapper.unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(31);
});

it('requests a saved folder permission only after clicking reconnect', async () => {
  const saved = directory(1);
  vi.mocked(saved.queryPermission).mockResolvedValue('prompt');
  vi.mocked(saved.requestPermission)
    .mockResolvedValueOnce('denied')
    .mockResolvedValueOnce('granted');
  vi.mocked(readWallpaperFolder).mockResolvedValue(saved);
  const wrapper = await show();
  expect(saved.requestPermission).not.toHaveBeenCalled();
  expect(wrapper.findAll('[data-folder-image]')).toHaveLength(0);
  await wrapper.get('[data-folder-reconnect]').trigger('click');
  await flushPromises();
  expect(toastItems.value.some((item) => item.message.includes('未获得读取权限'))).toBe(true);
  await wrapper.get('[data-folder-reconnect]').trigger('click');
  await flushPromises();
  expect(wrapper.findAll('[data-folder-image]')).toHaveLength(1);
});

it('preserves the current folder when the native chooser is cancelled', async () => {
  vi.mocked(readWallpaperFolder).mockResolvedValue(directory(1));
  vi.stubGlobal(
    'showDirectoryPicker',
    vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError')),
  );
  const wrapper = await show();
  await wrapper.get('[data-folder-choose]').trigger('click');
  await flushPromises();
  expect(toastItems.value.some((item) => item.key === 'folder-error')).toBe(false);
  expect(wrapper.findAll('[data-folder-image]')).toHaveLength(1);
});

it('keeps browsing available if saving the directory handle fails', async () => {
  vi.stubGlobal('showDirectoryPicker', vi.fn().mockResolvedValue(directory(1)));
  vi.mocked(saveWallpaperFolder).mockRejectedValue(new Error('IDB denied'));
  const wrapper = await show();
  await wrapper.get('[data-folder-choose]').trigger('click');
  await flushPromises();
  expect(saveWallpaperFolder).toHaveBeenCalledWith(
    'account-a:folder',
    expect.objectContaining({ name: 'Pictures' }),
  );
  expect(wrapper.findAll('[data-folder-image]')).toHaveLength(1);
  expect(toastItems.value.some((item) => item.message.includes('文件夹仅在本次打开时可用'))).toBe(true);
});

it('previews a file before emitting an explicit wallpaper choice', async () => {
  vi.mocked(readWallpaperFolder).mockResolvedValue(directory(1));
  const wrapper = await show();
  await wrapper.get('[data-folder-image]').trigger('click');
  await flushPromises();
  expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
  expect(wrapper.emitted('select')).toBeUndefined();
  await wrapper.get('[data-folder-apply]').trigger('click');
  expect(wrapper.emitted('select')?.[0]?.[0]).toBeInstanceOf(File);
  expect(HTMLDialogElement.prototype.close).toHaveBeenCalled();
});

it('drops delayed reads from the old account scope', async () => {
  let finish!: (folder: WallpaperDirectory) => void;
  vi.mocked(readWallpaperFolder).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const wrapper = mount(LocalWallpaperFolder, {
    props: { storageKey: 'account-a:folder', disabled: false },
  });
  wrappers.push(wrapper);
  await wrapper.setProps({ storageKey: 'account-b:folder' });
  await flushPromises();
  finish(directory(2));
  await flushPromises();
  expect(readWallpaperFolder).toHaveBeenLastCalledWith('account-b:folder');
  expect(wrapper.text()).not.toContain('Pictures');
  expect(wrapper.findAll('[data-folder-image]')).toHaveLength(0);
});

it('filters unsupported entries and stops scanning when cancelled', async () => {
  const folder = directory(0);
  folder.values = async function* () {
    yield { kind: 'directory', name: 'nested.png', getFile: vi.fn() };
    yield { kind: 'file', name: 'notes.txt', getFile: vi.fn() };
    yield { kind: 'file', name: 'photo.AVIF', getFile: vi.fn() };
  };
  expect(
    (await listWallpaperFiles(folder, new AbortController().signal)).map((entry) => entry.name),
  ).toEqual(['photo.AVIF']);
  const controller = new AbortController();
  controller.abort();
  await expect(listWallpaperFiles(folder, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
});
