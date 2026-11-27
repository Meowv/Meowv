import { defineComponent, h, ref, shallowRef } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { readLocalWallpaper } from './wallpaperStorage';
import { cacheCloudWallpaper, removeCloudWallpaperCache } from './wallpaperStorage';
import { studioApi } from '@/core/api';
import { useWallpaperUrl } from './useWallpaperUrl';
import { canDisplayWallpaper } from './wallpaperImage';

vi.mock('./wallpaperStorage', async (original) => ({
  ...(await original<object>()),
  readLocalWallpaper: vi.fn(),
  cacheCloudWallpaper: vi.fn(),
  removeCloudWallpaperCache: vi.fn(),
}));
vi.mock('./wallpaperImage', () => ({ canDisplayWallpaper: vi.fn() }));

const reference = 'local-wallpaper:12345678-1234-1234-1234-123456789abc';
const source = ref(reference);
const scope = shallowRef<ScopedStorage | null>(null);
const image = new Blob(['image'], { type: 'image/webp' });
let wrapper: VueWrapper | undefined;
let handle: ReturnType<typeof useWallpaperUrl>;

function open() {
  wrapper = mount(
    defineComponent({
      setup() {
        handle = useWallpaperUrl(
          () => source.value,
          () => scope.value,
          '/fallback.jpg',
        );
        return () => h('div');
      },
    }),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  source.value = reference;
  scope.value = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://studio.example',
    userId: 'a',
  });
  vi.mocked(readLocalWallpaper).mockResolvedValue(image);
  vi.mocked(cacheCloudWallpaper).mockResolvedValue(undefined);
  vi.mocked(removeCloudWallpaperCache).mockResolvedValue(undefined);
  vi.mocked(canDisplayWallpaper).mockResolvedValue(true);
  URL.createObjectURL = vi.fn(() => 'blob:current');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
});

it('loads a local asset and releases the owned URL on replacement and unmount', async () => {
  open();
  await flushPromises();
  expect(handle.url.value).toBe('blob:current');
  source.value = 'https://example.test/image.jpg';
  await flushPromises();
  expect(handle.url.value).toBe(source.value);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:current');
  source.value = reference;
  await flushPromises();
  wrapper?.unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

it('keeps legacy data URLs readable without an asset lookup', async () => {
  source.value = 'data:image/png;base64,legacy';
  open();
  await flushPromises();
  expect(handle.url.value).toBe(source.value);
  expect(readLocalWallpaper).not.toHaveBeenCalled();
});

it('falls back on a missing asset and retries without replacing its saved reference', async () => {
  vi.mocked(readLocalWallpaper).mockResolvedValueOnce(null);
  open();
  await flushPromises();
  expect(handle.url.value).toBe('/fallback.jpg');
  expect(handle.unavailable.value).toBe(true);
  await handle.refresh();
  expect(handle.url.value).toBe('blob:current');
  expect(source.value).toBe(reference);
  expect(handle.unavailable.value).toBe(false);
});

it('drops a delayed read after a scope change and clears the previous account image', async () => {
  let finish!: (image: Blob) => void;
  open();
  await flushPromises();
  vi.mocked(readLocalWallpaper).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const oldRead = handle.refresh();
  scope.value = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://studio.example',
    userId: 'b',
  });
  vi.mocked(readLocalWallpaper).mockResolvedValueOnce(null);
  await flushPromises();
  expect(handle.url.value).toBe('/fallback.jpg');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:current');
  finish(image);
  await oldRead;
  expect(handle.url.value).toBe('/fallback.jpg');
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
});

it('does not create a URL for a read that finishes after unmount', async () => {
  let finish!: (image: Blob) => void;
  vi.mocked(readLocalWallpaper).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  open();
  wrapper?.unmount();
  finish(image);
  await flushPromises();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it('falls back and releases an asset rejected by the browser decoder', async () => {
  vi.mocked(canDisplayWallpaper).mockResolvedValueOnce(false);
  open();
  await flushPromises();
  expect(handle.url.value).toBe('/fallback.jpg');
  expect(handle.unavailable.value).toBe(true);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:current');
});

it('downloads a missing cloud image and caches it in the current account scope', async () => {
  source.value = 'cloud-wallpaper:' + 'a'.repeat(64);
  vi.mocked(readLocalWallpaper).mockResolvedValue(null);
  const download = vi.spyOn(studioApi.user, 'background').mockResolvedValue(image);
  open();
  await flushPromises();
  expect(download).toHaveBeenCalledWith('a'.repeat(64), expect.any(AbortSignal));
  expect(cacheCloudWallpaper).toHaveBeenCalledWith(scope.value, source.value, image);
  expect(handle.url.value).toBe('blob:current');
  download.mockRestore();
});

it('uses the account-scoped cloud cache without a network request', async () => {
  source.value = 'cloud-wallpaper:' + 'a'.repeat(64);
  const download = vi.spyOn(studioApi.user, 'background');
  open();
  await flushPromises();
  expect(download).not.toHaveBeenCalled();
  expect(handle.url.value).toBe('blob:current');
  download.mockRestore();
});

it('invalidates a cloud cache entry rejected by the browser decoder', async () => {
  source.value = 'cloud-wallpaper:' + 'a'.repeat(64);
  vi.mocked(canDisplayWallpaper).mockResolvedValueOnce(false);
  open();
  await flushPromises();
  expect(removeCloudWallpaperCache).toHaveBeenCalledWith(scope.value, source.value);
  expect(handle.unavailable.value).toBe(true);
});

it('discards a cloud download that completes after leaving its account scope', async () => {
  source.value = 'cloud-wallpaper:' + 'a'.repeat(64);
  vi.mocked(readLocalWallpaper).mockResolvedValue(null);
  let finish!: (image: Blob) => void;
  const download = vi.spyOn(studioApi.user, 'background').mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  open();
  await flushPromises();
  expect(download).toHaveBeenCalledOnce();
  scope.value = null;
  await flushPromises();
  finish(image);
  await flushPromises();
  expect(cacheCloudWallpaper).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(handle.url.value).toBe('/fallback.jpg');
});
