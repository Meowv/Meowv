import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive } from 'vue';
import { meowvOSApi } from '@/core/api';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { defaultWallpaperConfig } from '@/domain/wallpaper';
import { useWallpaperStore, useWallpaperScheduler, catalogSource } from './store';
import { prepareWallpaper } from './media';
import { wallpaperRepository } from '../catalog/repository';
import type { WallpaperCategory, WallpaperItem } from '../catalog/types';

vi.mock('./media', () => ({
  prepareWallpaper: vi.fn(async () => ({ kind: 'color', color: '#111111', release: vi.fn() })),
}));
vi.mock('../catalog/repository', () => ({
  resetWallpaperRepository: vi.fn(),
  wallpaperRepository: { categories: vi.fn(), query: vi.fn(), random: vi.fn() },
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
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://meowv-os.test',
    userId: 'a',
  });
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

const beautyCategory: WallpaperCategory = {
  id: 4001,
  name: '美女',
  level: 1,
  parentId: null,
  deviceType: 'desktop',
  contentType: 'dynamic',
  sortOrder: 0,
};

function mockDefaultCatalog(item: WallpaperItem): void {
  vi.mocked(wallpaperRepository.categories).mockResolvedValue([beautyCategory]);
  vi.mocked(wallpaperRepository.query).mockResolvedValue({
    items: [item],
    nextCursor: null,
    hasMore: false,
  });
}

it('uses the first wallpaper of the 电脑-动态 美女 category when no wallpaper was chosen', async () => {
  const first = {
    ...catalogItem(83047),
    contentType: 'dynamic' as const,
    previewVideoUrl: 'https://example.test/83047.mp4',
  };
  mockDefaultCatalog(first);
  const { wallpaper, storage } = await setup();
  const fallback = vi.fn(async () => ({
    date: localDate(),
    url: 'https://www.bing.com/th?id=today',
  }));

  expect(await wallpaper.refreshDefaultWallpaper(fallback)).toBe(true);
  expect(wallpaperRepository.categories).toHaveBeenCalledWith(
    'desktop',
    'dynamic',
    expect.anything(),
  );
  expect(wallpaperRepository.query).toHaveBeenCalledWith(
    {
      device: 'desktop',
      content: 'dynamic',
      categoryId: 4001,
      keyword: null,
      cursor: null,
      pageSize: 1,
    },
    expect.anything(),
  );
  expect(wallpaper.active.source).toEqual(catalogSource(first));
  expect(fallback).not.toHaveBeenCalled();
  expect(await wallpaper.read(storage)).toMatchObject({
    daily: { date: localDate(), source: catalogSource(first) },
  });
  expect(await wallpaper.refreshDefaultWallpaper(fallback)).toBe(false);
  expect(wallpaperRepository.query).toHaveBeenCalledOnce();
});

it('falls back to the Bing daily image when the default category is unavailable', async () => {
  vi.mocked(wallpaperRepository.categories).mockRejectedValue(new Error('catalog unavailable'));
  const { wallpaper, storage } = await setup();
  const get = vi.fn(async () => ({ date: localDate(), url: 'https://www.bing.com/th?id=today' }));

  expect(await wallpaper.refreshDefaultWallpaper(get)).toBe(true);
  expect(get).toHaveBeenCalledOnce();
  expect(wallpaper.active.source).toEqual({
    kind: 'remote',
    mediaType: 'image',
    url: 'https://www.bing.com/th?id=today',
  });
  expect(await wallpaper.read(storage)).toMatchObject({
    daily: {
      date: localDate(),
      source: { kind: 'remote', mediaType: 'image', url: 'https://www.bing.com/th?id=today' },
    },
  });
  expect(await wallpaper.refreshDefaultWallpaper(get)).toBe(false);
  expect(get).toHaveBeenCalledOnce();
});

it('ignores the legacy Bing daily cache and loads the new default wallpaper', async () => {
  const first = {
    ...catalogItem(83047),
    contentType: 'dynamic' as const,
    previewVideoUrl: 'https://example.test/83047.mp4',
  };
  mockDefaultCatalog(first);
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://meowv-os.test',
    userId: 'a',
  });
  await storage.setJson('wallpaper-config:v1', {
    history: [],
    historyIndex: -1,
    daily: { date: localDate(), url: 'https://www.bing.com/th?id=legacy' },
  });
  const wallpaper = useWallpaperStore();
  wallpaper.restore(storage, await wallpaper.read(storage));

  expect(await wallpaper.refreshDefaultWallpaper()).toBe(true);
  expect(wallpaper.active.source).toEqual(catalogSource(first));
});

it('stops applying the default wallpaper once the user chose a wallpaper', async () => {
  mockDefaultCatalog({
    ...catalogItem(1),
    contentType: 'dynamic',
    previewVideoUrl: 'https://example.test/1.mp4',
  });
  const { wallpaper } = await setup();
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#334455' });

  expect(await wallpaper.refreshDefaultWallpaper()).toBe(false);
  expect(wallpaperRepository.categories).not.toHaveBeenCalled();
  expect(wallpaper.active.source).toEqual({ kind: 'color', color: '#334455' });
});

it('restores the default category wallpaper after the user chose another source', async () => {
  const first = {
    ...catalogItem(83047),
    contentType: 'dynamic' as const,
    previewVideoUrl: 'https://example.test/83047.mp4',
  };
  mockDefaultCatalog(first);
  const { wallpaper } = await setup();
  await wallpaper.setWallpaper('manual', { kind: 'color', color: '#334455' });
  await wallpaper.applyCatalog(catalogItem(7));
  const fetchDaily = vi.spyOn(meowvOSApi.wallpaper, 'bingDaily');

  expect(await wallpaper.resetToDaily()).toBe(true);
  expect(fetchDaily).not.toHaveBeenCalled();
  expect(wallpaper.state.config.desktop.manager).toBe('manual');
  expect(wallpaper.state.config.desktop.app.current).toBeNull();
  expect(wallpaper.state.config.lockScreen.followDesktop).toBe(true);
  expect(wallpaper.active.source).toEqual(catalogSource(first));
});

it('refreshes the default wallpaper after the local date changes', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T10:00:00'));
  const first = {
    ...catalogItem(1),
    contentType: 'dynamic' as const,
    previewVideoUrl: 'https://example.test/1.mp4',
  };
  const nextItem = {
    ...catalogItem(2),
    contentType: 'dynamic' as const,
    previewVideoUrl: 'https://example.test/2.mp4',
  };
  mockDefaultCatalog(first);
  const { wallpaper } = await setup();
  await wallpaper.refreshDefaultWallpaper();

  vi.setSystemTime(new Date('2026-12-06T10:00:00'));
  mockDefaultCatalog(nextItem);
  expect(await wallpaper.refreshDefaultWallpaper()).toBe(true);
  expect(wallpaperRepository.query).toHaveBeenCalledTimes(2);
  expect(wallpaper.active.source).toEqual(catalogSource(nextItem));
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
  await wallpaper.updateAppPreferences((options) => {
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
  await wallpaper.updateAppPreferences((options) => {
    options.random.scope = 'categories';
  });
  expect(wallpaper.randomSelectionIssue).toBe('categories');
  await wallpaper.updateAppPreferences((options) => {
    options.random.categoryIds = [5];
  });
  expect(wallpaper.randomSelectionIssue).toBeNull();
  await wallpaper.toggleFavorite(catalogItem(1));
  await wallpaper.updateAppPreferences((options) => {
    options.random.scope = 'favorites';
    options.random.devices = ['mobile'];
  });
  expect(wallpaper.randomSelectionIssue).toBe('favorites');
  await wallpaper.updateAppPreferences((options) => {
    options.random.devices = ['desktop'];
    options.random.content = 'all';
  });
  expect(wallpaper.randomSelectionIssue).toBeNull();
});

it('copies a config restored from a reactive proxy', async () => {
  const { wallpaper, storage } = await setup();
  wallpaper.restore(storage, {
    config: reactive(defaultWallpaperConfig()),
    favorites: [],
    history: [],
    historyIndex: -1,
    daily: null,
  });

  await expect(wallpaper.setWallpaper('manual', { kind: 'color', color: '#334455' })).resolves.toBe(
    true,
  );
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
