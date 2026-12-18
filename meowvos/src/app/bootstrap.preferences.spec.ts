import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setApiClient } from '@/core/api';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { normalizeServerOrigin } from '@/core/storage/namespace';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { defaultWallpaperConfig } from '@/domain/wallpaper';
import { useAuthStore } from '@/features/account';
import { useControlCenterStore } from '@/features/control-center';
import { usePreferencesStore } from '@/features/preferences';
import { useWallpaperStore } from '@/features/wallpaper';
import { bootstrap } from './bootstrap';

const apiBaseUrl = '/api/v1';
const profile = { id: 'reader', email: 'reader@example.test' };
const emptyControls = { version: 1, items: [], menuBar: [] };
function otherResponse(url: string) {
  if (url.endsWith('/identity/users/me')) return Response.json(profile);
  if (url.endsWith('/workspace/layouts/current'))
    return Response.json({ revision: 0, layout: null, exists: false, updated_at: null });
  return new Response(null, { status: 404 });
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  vi.unstubAllGlobals();
  setApiClient(null);
});

it.each(['daily', 'cloud'])(
  'applies wallpaper and empty controls without a PUT when %s arrives first',
  async (first) => {
    const config = defaultWallpaperConfig();
    config.desktop.manual.source = { kind: 'color', color: '#334455' };
    const favorites = [
      {
        id: 7,
        deviceType: 'desktop',
        contentType: 'static',
        coverUrl: 'https://example.test/wall.jpg',
      },
    ];
    const preferences = { wallpaper: { config, favorites }, controlCenter: emptyControls };
    const writes = vi.fn();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal('fetch', async (url: string, request: RequestInit) => {
      if (url.endsWith('/workspace/preferences/current')) {
        if (request.method === 'PUT') writes();
        if (first !== 'cloud') await gate;
        return Response.json({ revision: 1, preferences });
      }
      if (url.endsWith('/wallpapers/bing')) {
        if (first !== 'daily') await gate;
        return Response.json({ date: '2026-12-16', url: 'https://www.bing.com/th?id=daily' });
      }
      return otherResponse(url);
    });
    const boot = await bootstrap({ apiBaseUrl, storageOverride: new MemoryStorageAdapter() });
    const wallpaper = useWallpaperStore();
    const settings = usePreferencesStore();
    try {
      if (first === 'cloud')
        await vi.waitFor(() => expect(useControlCenterStore().items).toEqual([]));
      else await vi.waitFor(() => expect(wallpaper.state.daily?.date).toBe('2026-12-16'));
      release();
      await vi.waitFor(() => {
        expect(wallpaper.state.daily?.date).toBe('2026-12-16');
        expect(wallpaper.active.source).toEqual(config.desktop.manual.source);
        expect(useControlCenterStore().items).toEqual([]);
        expect(useControlCenterStore().menuBar).toEqual([]);
      });
      expect(wallpaper.state.favorites).toEqual(favorites);
      await settings.flushLocalWrites();
      expect(settings.preferencePending).toBe(false);
      expect(await settings.pullRemote()).toBe(true);
      expect(writes).not.toHaveBeenCalled();
    } finally {
      release();
      boot.dispose();
    }
  },
);

it.each(['reader', 'other'])(
  'keeps edits in the offline account across reload and re-verification as %s',
  async (id) => {
    const storageOverride = new MemoryStorageAdapter();
    const serverOrigin = normalizeServerOrigin(apiBaseUrl);
    const visitor = new ScopedStorage(storageOverride, { serverOrigin, userId: null });
    const account = new ScopedStorage(storageOverride, { serverOrigin, userId: profile.id });
    await visitor.setJson('identity', profile);
    const original = { linkOpenMode: 'new-tab' };
    await account.setJson('settings', { revision: 3, ...original, syncedPreferences: original });
    let online = false;
    const operations: string[] = [];
    vi.stubGlobal('fetch', async (url: string, request: RequestInit) => {
      if (url.endsWith('/identity/users/me')) {
        if (!online) throw new Error('offline');
        operations.push('profile');
        return Response.json({ ...profile, id });
      }
      if (url.endsWith('/workspace/preferences/current')) {
        operations.push(request.method!);
        if (request.method === 'PUT') {
          const { preferences } = JSON.parse(String(request.body));
          expect(preferences.linkOpenMode).toBe('same-tab');
          return Response.json({ revision: 4, preferences });
        }
        return Response.json({ revision: 3, preferences: original });
      }
      return otherResponse(url);
    });
    const first = await bootstrap({ apiBaseUrl, storageOverride });
    await usePreferencesStore().setLinkOpenMode('same-tab');
    expect(usePreferencesStore().preferencePending).toBe(true);
    first.dispose();
    setActivePinia(createPinia());
    const boot = await bootstrap({ apiBaseUrl, storageOverride });
    try {
      expect(usePreferencesStore().linkOpenMode).toBe('same-tab');
      expect(operations).toEqual([]);
      online = true;
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => {
        expect(useAuthStore().userId).toBe(id);
        expect(operations).toContain('GET');
        expect(usePreferencesStore().preferenceSyncing).toBe(false);
      });
      const same = id === profile.id;
      expect(operations).toEqual(same ? ['profile', 'GET', 'PUT'] : ['profile', 'GET']);
      expect(usePreferencesStore().linkOpenMode).toBe(same ? 'same-tab' : 'new-tab');
      expect(await account.getJson('settings')).toMatchObject({
        linkOpenMode: 'same-tab',
        pendingPreferenceKeys: same ? [] : ['linkOpenMode'],
      });
    } finally {
      boot.dispose();
    }
  },
);

it('applies a chosen cloud control layout only after editing ends', async () => {
  let revision = 1;
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('/workspace/preferences/current')
      ? Response.json({
          revision,
          preferences:
            revision === 1
              ? { lockIdleTimeout: 60 }
              : {
                  lockIdleTimeout: 300,
                  controlCenter: emptyControls,
                },
        })
      : otherResponse(url),
  );
  const boot = await bootstrap({ apiBaseUrl, storageOverride: new MemoryStorageAdapter() });
  const controls = useControlCenterStore();
  const settings = usePreferencesStore();
  try {
    await vi.waitFor(() => expect(settings.lockIdleTimeout).toBe(60));
    controls.setEditing(true);
    revision++;
    await settings.setLockIdleTimeout(900);
    expect(await settings.pullRemote()).toBe(false);
    expect(settings.preferenceConflict).not.toBeNull();
    expect(await settings.resolvePreferences(false)).toBe(true);
    expect(settings.lockIdleTimeout).toBe(300);
    expect(controls.items.length).toBeGreaterThan(0);
    controls.setEditing(false);
    expect(controls.items).toEqual([]);
    expect(controls.menuBar).toEqual([]);
  } finally {
    boot.dispose();
  }
});
