import { createPinia, setActivePinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
import { setApiClient } from '@/core/api';
import { normalizeServerOrigin } from '@/core/storage/namespace';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { useDesktopStore, useWidgetCenterStore } from '@/features/desktop';
import { useSyncStore } from '@/features/layout-sync';
import { bootstrap } from './bootstrap';

afterEach(() => {
  useSyncStore().stop();
  setApiClient(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('restores the local desktop when the profile API takes too long', async () => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  const reportProgress = vi.fn();
  let profileSignal: AbortSignal | null | undefined;
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    if (!url.endsWith('/identity/users/me'))
      return Promise.resolve(new Response(null, { status: 503 }));
    profileSignal = options.signal;
    return new Promise((_, reject) => {
      profileSignal?.addEventListener('abort', () => reject(profileSignal?.reason), { once: true });
    });
  });

  const boot = bootstrap({
    apiBaseUrl: '/api/v1',
    storageOverride: new MemoryStorageAdapter(),
    reportProgress,
  });
  await vi.advanceTimersByTimeAsync(4_999);
  expect(profileSignal?.aborted).toBe(false);
  expect(reportProgress).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);

  expect(profileSignal?.aborted).toBe(true);
  expect((await boot).scopeReady.value).toBe(true);
  expect(useDesktopStore().layout.pages[0]?.length).toBeGreaterThan(0);
  expect(reportProgress.mock.calls).toEqual([['account'], ['layout']]);
});

it('uploads the guest desktop when the cloud has no layout yet', async () => {
  setActivePinia(createPinia());
  const storage = new MemoryStorageAdapter();
  const visitor = new ScopedStorage(storage, {
    serverOrigin: normalizeServerOrigin('/api/v1'),
    userId: null,
  });
  const guest = {
    pages: [
      [{ id: 'guest', type: 'link' as const, title: 'Guest', url: 'https://example.test/guest' }],
    ],
  };
  await visitor.setJson('layout', { layout: guest, pendingSync: true });

  const writes: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, options?: RequestInit) => {
    if (url.endsWith('/identity/users/me')) {
      return Response.json({
        id: 'user',
        email: 'user@example.test',
        avatarRevision: 0,
        hasCustomAvatar: false,
      });
    }
    if (url.endsWith('/workspace/layouts/current') && options?.method === 'PUT') {
      const layout = JSON.parse(String(options.body)).layout;
      writes.push(layout);
      return Response.json({ revision: 1, layout, exists: true, updated_at: null });
    }
    if (url.endsWith('/workspace/layouts/current'))
      return Response.json({ revision: 0, layout: null, exists: false, updated_at: null });
    return Response.json(null);
  });

  await bootstrap({ apiBaseUrl: '/api/v1', storageOverride: storage });

  await vi.waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toEqual(guest);
  expect(useDesktopStore().layout.pages[0]).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: 'guest' })]),
  );
});

it('applies cloud app pins and reading widgets after the local desktop is ready', async () => {
  setActivePinia(createPinia());
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/identity/users/me'))
      return Response.json({
        id: 'reader',
        email: 'reader@example.test',
        avatarRevision: 0,
        hasCustomAvatar: false,
      });
    if (url.endsWith('/workspace/preferences/current'))
      return Response.json({
        revision: 1,
        preferences: {
          dockPins: ['app-books', 'app-mind', 'app-whiteboard', 'app-chat'],
          appOrder: ['app-mermaid', 'app-markdown', 'app-camera', 'app-chat'],
          widgetCenter: {
            version: 1,
            items: [
              {
                id: 'widget-center-reading',
                type: 'widget',
                widgetType: 'booksContinue',
                widgetSize: 'medium',
              },
            ],
          },
        },
      });
    if (url.endsWith('/workspace/layouts/current'))
      return Response.json({ revision: 0, layout: null, exists: false, updated_at: null });
    return new Response(null, { status: 404 });
  });
  const boot = await bootstrap({
    apiBaseUrl: '/api/v1',
    storageOverride: new MemoryStorageAdapter(),
  });
  try {
    await vi.waitFor(() =>
      expect(useDesktopStore().dockPins).toEqual([
        'app-apps',
        'app-books',
        'app-mind',
        'app-whiteboard',
        'app-chat',
      ]),
    );
    expect(useDesktopStore().appOrder).toEqual([
      'app-mermaid',
      'app-markdown',
      'app-camera',
      'app-chat',
    ]);
    expect(useWidgetCenterStore().items.map((item) => item.widgetType)).toEqual(['booksContinue']);
  } finally {
    boot.dispose();
  }
});
