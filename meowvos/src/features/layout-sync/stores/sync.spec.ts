import { withSystemApps } from '@/domain/systemApps';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { ApiClient, setApiClient } from '@/core/api';
import { useAuthStore } from '@/features/account';
import { useDesktopStore } from '@/features/desktop';
import type { DesktopLayout } from '@/domain/desktop';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { useSyncStore } from './sync';

const layoutWith = (id: string): DesktopLayout => ({
  pages: [[{ id, type: 'link', title: id, url: `https://example.test/${id}` }]],
});

const envelope = (layout: DesktopLayout, revision: number) => ({
  revision,
  layout,
  exists: true,
  updated_at: null,
});

const emptyEnvelope = { revision: 0, layout: null, exists: false, updated_at: null };

beforeEach(() => {
  setActivePinia(createPinia());
  useAuthStore().$patch({
    status: 'authenticated',
    profile: {
      id: 'account',
      email: 'example@example.test',
      avatarRevision: 0,
      hasCustomAvatar: false,
    },
  });
});

afterEach(() => {
  useSyncStore().stop();
  setApiClient(null);
});

function useApi(fetchImpl: typeof fetch): void {
  setApiClient(new ApiClient({ baseUrl: '/api/v1/os', fetchImpl }));
}

it('imports the guest layout when the cloud has no layout yet', async () => {
  const desktop = useDesktopStore();
  const guest = layoutWith('guest');
  desktop.restoreStorage(null, null);
  const writes: { body: unknown; match: string }[] = [];
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(emptyEnvelope);
    writes.push({
      body: JSON.parse(String(request?.body)).layout,
      match: (request?.headers as Record<string, string>)['If-Match']!,
    });
    return Response.json(envelope(guest, 1));
  });

  const sync = useSyncStore();
  sync.prepareGuest(guest);
  await sync.start();

  expect(writes).toEqual([{ body: guest, match: '"layout-0"' }]);
  expect(desktop.layout).toEqual(withSystemApps(guest));
  expect(desktop.syncedRevision).toBe(1);
  expect(desktop.pendingSync).toBe(false);
});

it('adopts the cloud layout and drops the guest layout when the cloud already has one', async () => {
  const desktop = useDesktopStore();
  const cloud = layoutWith('cloud');
  desktop.restoreStorage(null, null);
  const fetchImpl = vi.fn(async () => Response.json(envelope(cloud, 2)));
  useApi(fetchImpl);

  const sync = useSyncStore();
  sync.prepareGuest(layoutWith('guest'));
  await sync.start();

  expect(desktop.layout).toEqual(withSystemApps(cloud));
  expect(desktop.syncedRevision).toBe(2);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it('restores a legacy cloud media widget and syncs new size and style with the next edit', async () => {
  const desktop = useDesktopStore();
  const cloud: DesktopLayout = {
    pages: [
      [
        {
          id: 'radio',
          type: 'widget',
          title: 'Radio',
          widgetType: 'radio',
          widgetSize: 'mini',
        },
      ],
    ],
  };
  const writes: DesktopLayout[] = [];
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(envelope(cloud, 1));
    const next = JSON.parse(String(request?.body)).layout;
    writes.push(next);
    return Response.json(envelope(next, 2));
  });

  await useSyncStore().start();
  expect(desktop.layout.pages.flat().find(({ id }) => id === 'radio')?.widgetSize).toBe('medium');
  desktop.updateWidgetConfig('radio', { widgetType: 'radio', variant: 'waveform' });
  await vi.waitFor(() =>
    expect(writes[0]?.pages.flat().find(({ id }) => id === 'radio')).toMatchObject({
      widgetSize: 'medium',
      widgetConfig: { widgetType: 'radio', variant: 'waveform' },
    }),
  );
});

it('keeps the account layout ahead of the guest layout when the cloud is empty', async () => {
  const desktop = useDesktopStore();
  const account = layoutWith('account');
  desktop.restoreStorage(null, { layout: account, syncedRevision: null, pendingSync: true });
  const writes: unknown[] = [];
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(emptyEnvelope);
    writes.push(JSON.parse(String(request?.body)).layout);
    return Response.json(envelope(account, 1));
  });

  const sync = useSyncStore();
  sync.prepareGuest(layoutWith('guest'));
  await sync.start();

  expect(writes).toEqual([withSystemApps(account)]);
  expect(desktop.layout).toEqual(withSystemApps(account));
});

it('restores a newer cloud layout without sending an untouched local layout', async () => {
  const desktop = useDesktopStore();
  const cloud = layoutWith('cloud');
  desktop.restoreStorage(null, null);
  const fetchImpl = vi.fn(async () => Response.json(envelope(cloud, 2)));
  useApi(fetchImpl);

  await useSyncStore().start();
  expect(desktop.layout).toEqual(withSystemApps(cloud));
  expect(desktop.syncedRevision).toBe(2);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it('serializes local writes and preserves edits made while a write is in flight', async () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, {
    layout: layoutWith('original'),
    syncedRevision: 1,
    pendingSync: false,
  });
  const versions: string[] = [];
  let finishFirstWrite: ((value: Response) => void) | undefined;
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(envelope(layoutWith('original'), 1));
    versions.push((request?.headers as Record<string, string>)['If-Match']!);
    if (versions.length === 1)
      return new Promise((resolve) => {
        finishFirstWrite = resolve;
      });
    return Response.json(envelope(layoutWith('second'), 3));
  });

  const sync = useSyncStore();
  await sync.start();
  desktop.replaceLayout(layoutWith('first'));
  await vi.waitFor(() => expect(finishFirstWrite).toBeTypeOf('function'));
  desktop.replaceLayout(layoutWith('second'));
  finishFirstWrite!(Response.json(envelope(layoutWith('first'), 2)));
  await vi.waitFor(() => expect(desktop.syncedRevision).toBe(3));
  expect(versions).toEqual(['"layout-1"', '"layout-2"']);
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('second')));
  expect(desktop.pendingSync).toBe(false);
});

it('keeps local edits on a stale write and handles a second revision conflict', async () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, {
    layout: layoutWith('original'),
    syncedRevision: 1,
    pendingSync: false,
  });
  let cloud = envelope(layoutWith('original'), 1);
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(cloud);
    return Response.json(
      { title: 'Conflict', status: 409, code: 'revision_conflict', current: cloud },
      { status: 409 },
    );
  });

  const sync = useSyncStore();
  await sync.start();
  cloud = envelope(layoutWith('remote'), 2);
  const local = layoutWith('offline-edit');
  desktop.replaceLayout(local);
  await vi.waitFor(() => expect(sync.status).toBe('conflict'));
  expect(desktop.layout).toEqual(withSystemApps(local));

  cloud = envelope(layoutWith('remote-again'), 3);
  expect(await sync.resolve('localOverwriteCloud')).toBe(false);
  expect(sync.conflict?.remote.revision).toBe(3);
  expect(desktop.layout).toEqual(withSystemApps(local));

  expect(await sync.resolve('cloudOverwriteLocal')).toBe(true);
  expect(desktop.layout).toEqual(withSystemApps(cloud.layout!));
  expect(sync.status).toBe('saved');
});

it('ignores an old account response after its sync session stops', async () => {
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, null);
  let respond: ((value: Response) => void) | undefined;
  let oldSignal: AbortSignal | null | undefined;
  useApi(async (_url, request) => {
    oldSignal = request?.signal;
    return new Promise((resolve) => {
      respond = resolve;
    });
  });

  const sync = useSyncStore();
  const oldRequest = sync.start();
  await vi.waitFor(() => expect(respond).toBeTypeOf('function'));
  sync.stop();
  desktop.restoreStorage(null, { layout: layoutWith('other-account') });
  respond!(Response.json(envelope(layoutWith('old-account'), 2)));
  expect(await oldRequest).toBe(false);
  expect(oldSignal?.aborted).toBe(true);
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('other-account')));
  expect(sync.status).toBe('idle');
});

it('keeps the local layout only after saving against the conflicting cloud revision', async () => {
  const desktop = useDesktopStore();
  const original = layoutWith('original');
  const local = layoutWith('local');
  const remote = envelope(layoutWith('remote'), 2);
  desktop.restoreStorage(null, { layout: original, syncedRevision: 1, pendingSync: false });
  const writes: string[] = [];
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(envelope(original, 1));
    writes.push((request?.headers as Record<string, string>)['If-Match']!);
    if (writes.length === 1) {
      return Response.json(
        { title: 'Conflict', status: 409, code: 'revision_conflict', current: remote },
        { status: 409 },
      );
    }
    expect(JSON.parse(String(request?.body)).layout).toEqual(withSystemApps(local));
    return Response.json(envelope(local, 3));
  });

  const sync = useSyncStore();
  await sync.start();
  desktop.replaceLayout(local);
  await vi.waitFor(() => expect(sync.status).toBe('conflict'));
  expect(await sync.resolve('localOverwriteCloud')).toBe(true);
  expect(writes).toEqual(['"layout-1"', '"layout-2"']);
  expect(desktop.layout).toEqual(withSystemApps(local));
  expect(desktop.pendingSync).toBe(false);
});

function setupDeferredConflict() {
  const desktop = useDesktopStore();
  const auth = useAuthStore();
  const sync = useSyncStore();
  const storage = new MemoryStorageAdapter();
  const serverOrigin = 'https://test.invalid';
  const account = new ScopedStorage(storage, { serverOrigin, userId: auth.userId });
  const local = layoutWith('unsynced');
  desktop.restoreStorage(account, { layout: local, syncedRevision: 1, pendingSync: true });
  return { auth, desktop, sync, account, storage, serverOrigin };
}

it('persists the pause with local edits, skips all automatic layout requests and rereads only on request', async () => {
  const { desktop, sync, account } = setupDeferredConflict();
  let remote = envelope(layoutWith('cloud'), 2);
  const fetchImpl = vi.fn(async (_url, req) => {
    expect(req.method).toBe('GET');
    return Response.json(remote);
  });
  useApi(fetchImpl);
  await sync.start();
  expect(sync.dialogOpen).toBe(true);
  expect(await sync.defer()).toBe(true);
  expect(sync.dialogOpen).toBe(false);
  expect(await sync.resolve('localOverwriteCloud')).toBe(false);
  desktop.replaceLayout(layoutWith('while-paused'));
  window.dispatchEvent(new Event('online'));
  window.dispatchEvent(new Event('pagehide'));
  await desktop.flush();
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(await account.getJson('layout-deferred')).toMatchObject({
    layout: withSystemApps(layoutWith('while-paused')),
    syncedRevision: 1,
    pendingSync: true,
    layoutSyncDeferred: true,
  });

  sync.stop();
  expect(sync.conflict).toBeNull();
  // 同一浏览器中已打开的旧标签页可能更新普通布局；暂缓草稿不可被覆盖。
  await account.setJson('layout', { layout: layoutWith('old-tab-rewrite'), syncedRevision: 3 });
  desktop.restoreStorage(account, await desktop.readStorage(account));
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('while-paused')));
  remote = envelope(layoutWith('new-cloud'), 3);
  await sync.start();
  expect(sync.deferred).toBe(true);
  expect(sync.dialogOpen).toBe(false);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(await sync.review()).toBe(true);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(sync.conflict?.remote).toEqual(remote);
  expect(sync.conflict?.local).toEqual(withSystemApps(layoutWith('while-paused')));
  expect(desktop.syncedRevision).toBe(1);
});

it('does not expose a stale snapshot after a failed review; retries without changing data', async () => {
  const { desktop, sync } = setupDeferredConflict();
  const remote = envelope(layoutWith('cloud'), 2);
  let bad = false;
  useApi(async () => (bad ? Response.json({ ...remote, layout: null }) : Response.json(remote)));
  await sync.start();
  await sync.defer();
  bad = true;
  expect(await sync.review()).toBe(false);
  expect(sync.reviewFailed).toBe(true);
  expect(sync.conflict?.remote).toEqual(remote);
  expect(await sync.resolve('cloudOverwriteLocal')).toBe(false);
  expect(await sync.resolve('localOverwriteCloud')).toBe(false);
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('unsynced')));
  bad = false;
  expect(await sync.review()).toBe(true);
  expect(sync.reviewFailed).toBe(false);
  expect(sync.deferred).toBe(true);
});

it('preserves both snapshots if cloud changes again before confirmation', async () => {
  const { desktop, sync, account } = setupDeferredConflict();
  let remote = envelope(layoutWith('cloud'), 2);
  useApi(async () => Response.json(remote));
  await sync.start();
  await sync.defer();
  await sync.review();
  remote = envelope(layoutWith('changed-before-click'), 3);
  expect(await sync.resolve('cloudOverwriteLocal')).toBe(false);
  expect(sync.reviewUpdated).toBe(true);
  expect(sync.conflict?.remote).toEqual(remote);
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('unsynced')));
  expect(await sync.resolve('cloudOverwriteLocal')).toBe(true);
  expect(sync.dialogOpen).toBe(false);
  expect(sync.deferred).toBe(false);
  expect(desktop.layout).toEqual(withSystemApps(remote.layout));
  await desktop.flush();
  expect(await account.getJson('layout')).not.toHaveProperty('layoutSyncDeferred');
  expect(await account.getJson('layout-deferred')).toBeNull();
});

it('ignores a late review after deferring again or switching to another account', async () => {
  const { auth, desktop, sync, storage, serverOrigin } = setupDeferredConflict();
  const remote = envelope(layoutWith('cloud'), 2);
  let finish: ((value: Response) => void) | undefined;
  let requestSignal: AbortSignal | null | undefined;
  let hold = false;
  useApi(async (_url, options) => {
    if (!hold) return Response.json(remote);
    requestSignal = options?.signal;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  await sync.start();
  await sync.defer();
  hold = true;
  const first = sync.review();
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  const finishFirst = finish!;
  await sync.defer();
  const second = sync.review();
  await vi.waitFor(() => expect(finish).not.toBe(finishFirst));
  finishFirst(Response.json(envelope(layoutWith('late'), 8)));
  expect(await first).toBe(false);
  expect(sync.reviewing).toBe(true);
  expect(sync.conflict?.remote).toEqual(remote);

  sync.stop();
  auth.$patch({ profile: { ...auth.profile!, id: 'other' } });
  const otherScope = new ScopedStorage(storage, { serverOrigin, userId: auth.userId });
  desktop.restoreStorage(otherScope, { layout: layoutWith('other') });
  expect(sync.deferred).toBe(false);
  finish!(Response.json(envelope(layoutWith('old-account'), 12)));
  expect(await second).toBe(false);
  expect(requestSignal?.aborted).toBe(true);
  expect(sync.conflict).toBeNull();
  expect(sync.dialogOpen).toBe(false);
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('other')));
});

it('can save the local layout explicitly if the remote layout is gone', async () => {
  const { desktop, sync } = setupDeferredConflict();
  let remote: ReturnType<typeof envelope> | typeof emptyEnvelope = envelope(layoutWith('cloud'), 2);
  const writes: string[] = [];
  useApi(async (_url, options) => {
    if (options?.method === 'GET') return Response.json(remote);
    writes.push((options?.headers as Record<string, string>)['If-Match']!);
    return Response.json(envelope(desktop.layout, 1));
  });
  await sync.start();
  await sync.defer();
  remote = emptyEnvelope;
  expect(await sync.review()).toBe(true);
  expect(sync.conflict?.remote.exists).toBe(false);
  expect(await sync.resolve('cloudOverwriteLocal')).toBe(false);
  expect(await sync.resolve('localOverwriteCloud')).toBe(true);
  expect(writes).toEqual(['"layout-0"']);
  expect(sync.deferred).toBe(false);
});

it('does not replace a cloud layout with defaults if the paused local record is missing or malformed', async () => {
  const { desktop, sync, account } = setupDeferredConflict();
  const remote = envelope(layoutWith('only-good-copy'), 1);
  await account.setJson('layout', {
    layout: null,
    syncedRevision: 1,
    pendingSync: true,
    layoutSyncDeferred: true,
  });
  desktop.restoreStorage(account, await desktop.readStorage(account));
  expect(desktop.pendingSync).toBe(false);
  expect(sync.deferred).toBe(false);
  const fetchImpl = vi.fn(async (_url, req) => {
    expect(req.method).toBe('GET');
    return Response.json(remote);
  });
  useApi(fetchImpl);
  await sync.start();
  expect(desktop.layout).toEqual(withSystemApps(remote.layout));
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it('does not clear another paused draft if the main-layout save fails or a new draft has appeared', async () => {
  const { desktop, sync, account } = setupDeferredConflict();
  const remote = envelope(layoutWith('cloud'), 2);
  useApi(async () => Response.json(remote));
  await sync.start();
  await sync.defer();
  await sync.review();
  expect(await sync.resolve('cloudOverwriteLocal')).toBe(true);
  const write = vi
    .spyOn(account, 'setJson')
    .mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(desktop.flush()).rejects.toThrow('storage unavailable');
  expect(await account.getJson('layout-deferred')).toHaveProperty('layoutSyncDeferred', true);
  write.mockRestore();

  await account.setJson('layout-deferred', {
    layout: layoutWith('another-draft'),
    layoutSyncDeferred: true,
    pendingSync: true,
    deferredLayoutId: 'new-marker',
  });
  await desktop.flush();
  expect(await account.getJson('layout-deferred')).toHaveProperty('deferredLayoutId', 'new-marker');
});

it('does not use a local snapshot which a second tab has changed in the meantime', async () => {
  const { desktop, sync, account } = setupDeferredConflict();
  const remote = envelope(layoutWith('cloud'), 2);
  useApi(async () => Response.json(remote));
  await sync.start();
  await sync.defer();
  expect(await sync.review()).toBe(true);

  await account.setJson('layout-deferred', {
    layout: layoutWith('other-tab-edited'),
    layoutSyncDeferred: true,
    pendingSync: true,
    deferredLayoutId: 'newer',
  });
  expect(await sync.resolve('cloudOverwriteLocal')).toBe(false);
  expect(sync.changedInOtherTab).toBe(true);
  expect(sync.reviewFailed).toBe(true);
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('unsynced')));
  expect(await account.getJson('layout-deferred')).toHaveProperty('deferredLayoutId', 'newer');
});

it('serializes competing writes to the same deferred draft', async () => {
  const { desktop, account } = setupDeferredConflict();
  const other = useDesktopStore(createPinia());
  other.restoreStorage(account, {
    layout: layoutWith('other'),
    syncedRevision: 1,
    pendingSync: true,
  });
  desktop.setLayoutSyncDeferred(true);
  other.setLayoutSyncDeferred(true);
  const results = await Promise.allSettled([desktop.flush(), other.flush()]);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
  expect(await account.getJson('layout-deferred')).toHaveProperty('deferredLayoutId');
});
