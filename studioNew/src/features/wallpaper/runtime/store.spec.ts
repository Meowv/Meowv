import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { defaultWallpaperConfig } from '@/domain/wallpaper';
import { useWallpaperStore, useWallpaperScheduler } from './store';
import { prepareWallpaper } from './media';
import { wallpaperRepository } from '../catalog/repository';
import { removeLocalWallpaper } from '../wallpaperStorage';
import type { WallpaperItem } from '../catalog/types';

vi.mock('./media', () => ({
  prepareWallpaper: vi.fn(async () => ({ kind: 'color', color: '#111111', release: vi.fn() })),
  wallpaperFile: vi.fn(),
}));
vi.mock('../wallpaperStorage', async (original) => ({
  ...(await original<typeof import('../wallpaperStorage')>()),
  removeLocalWallpaper: vi.fn(async () => {}),
}));
vi.mock('../catalog/repository', () => ({
  resetWallpaperRepository: vi.fn(),
  wallpaperRepository: { random: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function setup() {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, { serverOrigin: 'https://studio.test', userId: 'a' });
  const wallpaper = useWallpaperStore();
  wallpaper.restore(storage, null);
  await wallpaper.read(storage);
  return { wallpaper, storage, adapter };
}

function catalogItem(id: number): WallpaperItem {
  return {
    id,
    title: String(id),
    author: null,
    tags: [],
    contentType: 'static',
    deviceType: 'desktop',
    coverUrl: 'https://example.test/' + id + '.webp',
    previewVideoUrl: null,
    width: null,
    height: null,
    durationSeconds: null,
    remoteCreatedAt: null,
  };
}

it('retains the original configuration if persistence fails after validation', async () => {
  const { wallpaper, adapter } = await setup();
  const original = wallpaper.state;
  vi.spyOn(adapter, 'set').mockRejectedValueOnce(new Error('Quota'));
  await expect(
    wallpaper.setWallpaper('manual', { kind: 'color', color: '#abc123' }),
  ).rejects.toThrow('save');
  expect(wallpaper.state).toBe(original);
  expect(wallpaper.loading).toBe(false);
});

it('keeps desktop and lock configuration apart and ignores old remote wallpaper after a new choice', async () => {
  const { wallpaper, storage } = await setup();
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#111111' });
  await wallpaper.setWallpaper('lockScreen', { kind: 'color', color: '#222222' });
  expect(wallpaper.active.source).toEqual({ kind: 'color', color: '#111111' });
  expect(wallpaper.lockScreen.source).toEqual({ kind: 'color', color: '#222222' });
  expect(await wallpaper.importRemoteLegacy('builtin-wallpaper:1')).toBe(false);

  wallpaper.resetScope();
  wallpaper.restore(storage, await wallpaper.read(storage));
  expect(wallpaper.active.source).toEqual({ kind: 'color', color: '#111111' });
  expect(wallpaper.lockScreen.source).toEqual({ kind: 'color', color: '#222222' });
});

it('discards a resource being validated when switching accounts', async () => {
  const { wallpaper, adapter } = await setup();
  let finish!: () => void;
  vi.mocked(prepareWallpaper).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ kind: 'color', color: '#abcdef', release: vi.fn() });
      }),
  );
  const pending = wallpaper.setWallpaper('manual', { kind: 'color', color: '#abcdef' });
  wallpaper.resetScope();
  const other = new ScopedStorage(adapter, { serverOrigin: 'https://studio.test', userId: 'b' });
  wallpaper.restore(other, null);
  finish();
  expect(await pending).toBe(false);
  expect(wallpaper.active.source).toEqual(defaultWallpaperConfig().desktop.manual.source);
  expect((await wallpaper.read(other))?.config).toEqual(defaultWallpaperConfig());
});

it('restores manual wallpaper after releasing app management and traverses wallpaper history', async () => {
  const { wallpaper } = await setup();
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#445566' });
  await wallpaper.applyCatalog(catalogItem(1));
  await wallpaper.applyCatalog(catalogItem(2));
  await wallpaper.previousWallpaper();
  expect(wallpaper.state.config.desktop.app.current).toMatchObject({ wallpaperId: 1 });
  await wallpaper.nextWallpaper();
  expect(wallpaper.state.config.desktop.app.current).toMatchObject({ wallpaperId: 2 });
  expect(wallpaperRepository.random).not.toHaveBeenCalled();
  await wallpaper.setManager(false);
  expect(wallpaper.active.source).toEqual({ kind: 'color', color: '#445566' });
});

it('keeps scheduling alive beyond the app window and catches up only once after a hidden interval', async () => {
  vi.useFakeTimers();
  const { wallpaper } = await setup();
  await wallpaper.applyCatalog(catalogItem(1));
  await wallpaper.updateAppPreferences((options) => {
    options.mode = 'random';
    options.schedule = { enabled: true, intervalMinutes: 1 };
  });
  const next = vi.spyOn(wallpaper, 'nextWallpaper').mockResolvedValue(true);
  let hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  const scope = effectScope();
  scope.run(() => useWallpaperScheduler(wallpaper));
  await nextTick();
  await vi.advanceTimersByTimeAsync(30000);
  hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(180000);
  expect(next).not.toHaveBeenCalled();
  hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
  expect(next).toHaveBeenCalledTimes(1);
  scope.stop();
  await vi.advanceTimersByTimeAsync(60000);
  expect(next).toHaveBeenCalledTimes(1);
  vi.restoreAllMocks();
});

it('persists a new visitor default before old general settings can change its migration source', async () => {
  const adapter = new MemoryStorageAdapter();
  const visitor = new ScopedStorage(adapter, { serverOrigin: 'https://studio.test', userId: null });
  const wallpaper = useWallpaperStore();
  wallpaper.restore(visitor, null);
  const saved = await wallpaper.read(visitor);
  wallpaper.resetScope();
  wallpaper.restore(visitor, saved, 'builtin-wallpaper:0');
  expect(wallpaper.active.source.kind).toBe('color');
});

it('allows the first server wallpaper to migrate into a newly restored account only once', async () => {
  const { wallpaper, storage } = await setup();
  const saved = await wallpaper.read(storage);
  wallpaper.resetScope();
  wallpaper.restore(storage, saved);
  expect(await wallpaper.importRemoteLegacy('builtin-wallpaper:1')).toBe(true);
  expect(wallpaper.active.source).toEqual({ kind: 'legacy', reference: 'builtin-wallpaper:1' });
  expect(await wallpaper.importRemoteLegacy('builtin-wallpaper:0')).toBe(false);
});

it('retains a local file referenced by the independent lock screen until both uses change', async () => {
  const { wallpaper, storage } = await setup();
  const reference = 'local-wallpaper:12345678-1234-1234-1234-123456789abc';
  const source = { kind: 'local', mediaType: 'image', reference } as const;
  await wallpaper.setWallpaper('manual', source);
  await wallpaper.setWallpaper('lockScreen', source);
  const original = wallpaper.active.source;
  await wallpaper.setEffects('manual', { blur: 12 });
  expect(wallpaper.active.source).toBe(original);
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#000000' });
  expect(removeLocalWallpaper).not.toHaveBeenCalled();
  await wallpaper.setWallpaper('lockScreen', { kind: 'color', color: '#ffffff' });
  expect(removeLocalWallpaper).toHaveBeenCalledWith(storage, reference);
});
