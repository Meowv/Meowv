import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { studioApi } from '@/core/api';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { prepareWallpaper } from './media';
import { canDisplayWallpaper } from '../wallpaperImage';
import {
  readLocalWallpaper,
  cacheCloudWallpaper,
  removeCloudWallpaperCache,
} from '../wallpaperStorage';

vi.mock('../wallpaperImage', () => ({ canDisplayWallpaper: vi.fn() }));
vi.mock('../wallpaperStorage', async (original) => ({
  ...(await original<typeof import('../wallpaperStorage')>()),
  readLocalWallpaper: vi.fn(),
  cacheCloudWallpaper: vi.fn(async () => {}),
  removeCloudWallpaperCache: vi.fn(async () => {}),
}));

const nativeURL = URL;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'URL',
    class extends nativeURL {
      static createObjectURL = vi
        .fn()
        .mockReturnValueOnce('blob:cached')
        .mockReturnValue('blob:fresh');
      static revokeObjectURL = vi.fn();
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const reference = 'cloud-wallpaper:' + 'a'.repeat(64);
const scope = new ScopedStorage(new MemoryStorageAdapter(), {
  serverOrigin: 'https://studio.test',
  userId: 'a',
});

it('refetches an unreadable old cloud cache and releases only the unusable object URL', async () => {
  vi.mocked(readLocalWallpaper).mockResolvedValue(new Blob(['broken'], { type: 'image/png' }));
  vi.mocked(canDisplayWallpaper).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const image = new Blob(['restored'], { type: 'image/png' });
  const fetch = vi.spyOn(studioApi.user, 'background').mockResolvedValue(image);

  const result = await prepareWallpaper(
    { kind: 'legacy', reference },
    scope,
    new AbortController().signal,
  );
  expect(fetch).toHaveBeenCalledOnce();
  expect(removeCloudWallpaperCache).toHaveBeenCalledWith(scope, reference);
  expect(cacheCloudWallpaper).toHaveBeenCalledWith(scope, reference, image);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cached');
  expect(result).toMatchObject({ kind: 'image', url: 'blob:fresh' });
  result.release();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fresh');
});

it('keeps new invalid cloud data out of the cache', async () => {
  vi.mocked(readLocalWallpaper).mockResolvedValue(null);
  vi.spyOn(studioApi.user, 'background').mockResolvedValue(
    new Blob(['html'], { type: 'text/html' }),
  );
  await expect(
    prepareWallpaper({ kind: 'legacy', reference }, scope, new AbortController().signal),
  ).rejects.toThrow('format');
  expect(cacheCloudWallpaper).not.toHaveBeenCalled();
});

it('loads a remote video once using normal media playback', async () => {
  const attempts: (string | null)[] = [];
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (
    this: HTMLVideoElement,
  ) {
    attempts.push(this.crossOrigin);
    Object.defineProperties(this, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } });
    queueMicrotask(() => this.dispatchEvent(new Event('loadeddata')));
  });
  const url = 'https://example.test/loop.mp4';
  const resource = await prepareWallpaper(
    { kind: 'remote', url, mediaType: 'video' },
    null,
    new AbortController().signal,
  );
  expect(resource).toMatchObject({ kind: 'video', url });
  expect(attempts).toEqual([null]);
});
