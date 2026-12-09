import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { meowvOSApi } from '@/core/api';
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
  const storage = new ScopedStorage(adapter, { serverOrigin: 'https://meowv-os.test', userId: 'a' });
  const wallpaper = useWallpaperStore();
  wallpaper.restore(storage, null);
  await wallpaper.read(storage);
  return { wallpaper, storage, adapter };
}

function localDate(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

it('applies the Bing daily image when no wallpaper was chosen and keeps it for the same day', async () => {
  const { wallpaper, storage } = await setup();
  const get = vi.fn(async () => ({ date: localDate(), url: 'https://www.bing.com/th?id=today' }));

  expect(await wallpaper.refreshDailyDefault(get)).toBe(true);
  expect(wallpaper.active.source).toEqual({ kind: 'remote', mediaType: 'image', url: 'https://www.bing.com/th?id=today' });
  expect(await wallpaper.read(storage)).toMatchObject({ daily: { date: localDate(), url: 'https://www.bing.com/th?id=today' } });
  expect(await wallpaper.refreshDailyDefault(get)).toBe(false);
  expect(get).toHaveBeenCalledOnce();
});

it('stops applying the daily image once the user chose a wallpaper', async () => {
  const { wallpaper } = await setup();
  const get = vi.fn(async () => ({ date: localDate(), url: 'https://www.bing.com/th?id=today' }));
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#334455' });

  expect(await wallpaper.refreshDailyDefault(get)).toBe(false);
  expect(get).not.toHaveBeenCalled();
  expect(wallpaper.active.source).toEqual({ kind: 'color', color: '#334455' });
});

it('restores the Bing daily wallpaper after the user chose another source', async () => {
  const { wallpaper } = await setup();
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#334455' });
  await wallpaper.applyCatalog(catalogItem(7));
  const fetchDaily = vi.spyOn(meowvOSApi.wallpaper, 'bingDaily').mockResolvedValue({
    date: localDate(), url: 'https://www.bing.com/th?id=reset', fetchedAt: 1,
  });

  expect(await wallpaper.resetToDaily()).toBe(true);
  expect(fetchDaily).toHaveBeenCalledOnce();
  expect(wallpaper.state.config.desktop.manager).toBe('manual');
  expect(wallpaper.state.config.desktop.app.current).toBeNull();
  expect(wallpaper.state.config.lockScreen.followDesktop).toBe(true);
  expect(wallpaper.active.source).toEqual({ kind: 'remote', mediaType: 'image', url: 'https://www.bing.com/th?id=reset' });
});

it('refreshes the daily image after the local date changes', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T10:00:00'));
  const { wallpaper } = await setup();
  await wallpaper.refreshDailyDefault(async () => ({ date: '2026-12-05', url: 'https://www.bing.com/th?id=a' }));

  vi.setSystemTime(new Date('2026-12-06T10:00:00'));
  const next = vi.fn(async () => ({ date: '2026-12-06', url: 'https://www.bing.com/th?id=b' }));
  expect(await wallpaper.refreshDailyDefault(next)).toBe(true);
  expect(next).toHaveBeenCalledOnce();
  expect(wallpaper.active.source).toEqual({ kind: 'remote', mediaType: 'image', url: 'https://www.bing.com/th?id=b' });
});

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

it('restores the desktop wallpaper and keeps the lock screen following it', async () => {
  const { wallpaper, storage } = await setup();
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#111111' });
  await wallpaper.setWallpaper('lockScreen', { kind: 'color', color: '#222222' });
  expect(wallpaper.active.source).toEqual({ kind: 'color', color: '#111111' });
  expect(wallpaper.lockScreen.source).toEqual({ kind: 'color', color: '#222222' });

  wallpaper.resetScope();
  wallpaper.restore(storage, await wallpaper.read(storage));
  expect(wallpaper.active.source).toEqual({ kind: 'color', color: '#111111' });
  expect(wallpaper.lockScreen.source).toEqual({ kind: 'color', color: '#111111' });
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
  const other = new ScopedStorage(adapter, { serverOrigin: 'https://meowv-os.test', userId: 'b' });
  wallpaper.restore(other, null);
  finish();
  expect(await pending).toBe(false);
  expect(wallpaper.active.source).toEqual(defaultWallpaperConfig().desktop.manual.source);
  expect(await wallpaper.read(other)).toBeNull();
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

it('keeps an active random schedule when applying a wallpaper unless fixed was chosen', async () => {
  const { wallpaper } = await setup();
  await wallpaper.updateAppPreferences(options => {
    options.mode = 'random';
    options.schedule.enabled = true;
  });
  const image = { ...catalogItem(1), applicationUrl: 'https://example.com/original.webp' };
  expect(await wallpaper.applyCatalog(image)).toBe(true);
  expect(wallpaper.state.config.desktop.app).toMatchObject({
    current: { url: image.applicationUrl },
    preferences: { mode: 'random', schedule: { enabled: true } },
  });
  expect(await wallpaper.applyCatalog(catalogItem(2), true)).toBe(true);
  expect(wallpaper.state.config.desktop.app.preferences.mode).toBe('fixed');
});

it('identifies empty and filtered-out random wallpaper sources', async () => {
  const { wallpaper } = await setup();
  await wallpaper.updateAppPreferences(options => { options.random.scope = 'categories'; });
  expect(wallpaper.randomSelectionIssue).toBe('categories');
  await wallpaper.updateAppPreferences(options => { options.random.categoryIds = [5]; });
  expect(wallpaper.randomSelectionIssue).toBeNull();
  await wallpaper.toggleFavorite(catalogItem(1));
  await wallpaper.updateAppPreferences(options => {
    options.random.scope = 'favorites';
    options.random.devices = ['mobile'];
  });
  expect(wallpaper.randomSelectionIssue).toBe('favorites');
  await wallpaper.updateAppPreferences(options => {
    options.random.devices = ['desktop'];
    options.random.content = 'all';
  });
  expect(wallpaper.randomSelectionIssue).toBeNull();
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
