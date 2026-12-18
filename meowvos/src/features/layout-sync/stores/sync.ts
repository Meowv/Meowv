import { defaultT } from '@/i18n';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { ApiError, meowvOSApi } from '@/core/api';
import type { SyncConflict, SyncStrategy } from '../sync/types';
import type { RemoteLayout } from '@/core/api/types';
import { withSystemApps } from '@/domain/systemApps';
import type { DesktopLayout } from '@/domain/desktop';
import { useAuthStore } from '@/features/account';
import { useDesktopStore } from '@/features/desktop';
import { allItems, cloneLayout } from '@/features/desktop';
import { layoutsEqual } from '../sync/normalize';

const DEBOUNCE_MS = 250;

type SyncStatus =
  'idle' | 'pending' | 'syncing' | 'saved' | 'deferred' | 'offline' | 'conflict' | 'error';

interface SyncSession {
  controller: AbortController;
  queue: Promise<unknown>;
  hasRead: boolean;
  userId: string | null;
  generation: number;
}

export const useSyncStore = defineStore('sync', () => {
  const auth = useAuthStore();
  const desktop = useDesktopStore();
  const status = ref<SyncStatus>('idle');
  const error = ref<string | null>(null);
  const conflict = ref<SyncConflict | null>(null);
  const resolving = ref(false);
  const dialogOpen = ref(false);
  const reviewing = ref(false);
  const reviewFailed = ref(false);
  const changedInOtherTab = ref(false);
  const reviewUpdated = ref(false);
  const deferred = computed(() => auth.isAuthenticated && desktop.layoutSyncDeferred);
  let reviewToken = 0;
  // 只有服务端确认的会话才允许云同步，离线缓存身份不得触发上传。
  const enabled = computed(() => auth.isVerified);

  let session: SyncSession | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopMutations: (() => void) | null = null;
  /** 游客作用域里的布局；仅在云端尚无布局且账号分区没有自己的改动时上传。 */
  let guestLayout: DesktopLayout | null = null;

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function isCurrent(active: SyncSession): boolean {
    return (
      session === active &&
      !active.controller.signal.aborted &&
      enabled.value &&
      active.userId === auth.userId &&
      active.generation === auth.sessionGeneration
    );
  }

  function enqueue(operation: (active: SyncSession) => Promise<boolean>): Promise<boolean> {
    const active = session;
    if (!active) return Promise.resolve(false);

    const result = active.queue.then(async () => {
      if (!isCurrent(active)) return false;
      try {
        return await operation(active);
      } catch (cause) {
        if (isCurrent(active)) saveError(cause);
        return false;
      }
    });
    active.queue = result;
    return result;
  }

  function setConflict(remote: RemoteLayout): void {
    conflict.value = {
      local: cloneLayout(desktop.layout),
      remote,
      localCount: allItems(desktop.layout).length,
      remoteCount: remote.layout ? allItems(remote.layout).length : 0,
    };
    status.value = deferred.value ? 'deferred' : 'conflict';
    dialogOpen.value = true;
    reviewFailed.value = false;
    changedInOtherTab.value = false;
  }

  /** 网络不可达与服务端拒绝要分开表达：前者可自动恢复，后者需要用户处理。 */
  function isOffline(cause: unknown): boolean {
    return (
      cause instanceof ApiError &&
      (cause.status === 0 || cause.code === 'network_error' || cause.code === 'timeout')
    );
  }

  function saveError(cause: unknown): void {
    const stale =
      cause instanceof ApiError && cause.status === 409 && cause.code === 'revision_conflict';
    const current = stale
      ? (cause.body as { current?: RemoteLayout } | undefined)?.current
      : undefined;
    if (current?.layout) {
      setConflict(current);
      if (deferred.value && resolving.value) reviewUpdated.value = true;
      error.value = null;
      return;
    }
    if (isOffline(cause)) {
      status.value = 'offline';
      error.value = defaultT('sync.error');
      return;
    }
    status.value = conflict.value ? 'conflict' : 'error';
    error.value = defaultT('sync.error');
  }

  function acceptSaved(envelope: RemoteLayout, saved: DesktopLayout): void {
    desktop.setLayoutSyncDeferred(false);
    desktop.acknowledgeSync(envelope.revision, saved);
    conflict.value = null;
    dialogOpen.value = false;
    reviewUpdated.value = false;
    error.value = null;
    // 同步期间可能又产生了新改动，此时不能标记为已保存。
    status.value = desktop.pendingSync ? 'pending' : 'saved';
  }

  async function write(
    active: SyncSession,
    layout: DesktopLayout,
    revision: number,
    replaceLocal = false,
    explicit = false,
  ): Promise<boolean> {
    const { signal } = active.controller;
    const before = desktop.layout;
    status.value = 'syncing';
    error.value = null;
    await desktop.flush();
    if (!isCurrent(active) || (deferred.value && !explicit)) return false;
    const envelope = await meowvOSApi.layout.put(layout, revision, signal);
    if (!isCurrent(active) || (deferred.value && !explicit)) return false;
    const replaced = replaceLocal && desktop.layout === before;
    if (replaced) desktop.replaceLayout(layout, 'sync');
    acceptSaved(envelope, replaced ? desktop.layout : layout);
    return true;
  }

  async function read(active: SyncSession): Promise<boolean> {
    if (deferred.value || resolving.value || conflict.value) return false;

    const { signal } = active.controller;
    status.value = 'syncing';
    error.value = null;
    const remote = await meowvOSApi.layout.get(signal);
    if (!isCurrent(active) || deferred.value) return false;
    active.hasRead = true;

    if (!remote.exists) {
      if (desktop.pendingSync) return write(active, desktop.layout, remote.revision);
      // 云端还没有布局：优先用游客期间的桌面建立第一份线上数据。
      const guest = guestLayout;
      if (guest) {
        const imported = await write(active, guest, remote.revision, true);
        if (imported) guestLayout = null;
        return imported;
      }
      acceptSaved(remote, desktop.layout);
      return true;
    }
    if (!remote.layout) throw new Error(defaultT('sync.incompleteLayout'));

    // 云端已有数据：直接采用线上副本，游客数据不再带入。
    guestLayout = null;
    if (layoutsEqual(desktop.layout, withSystemApps(remote.layout))) {
      acceptSaved(remote, desktop.layout);
      return true;
    }
    if (!desktop.pendingSync) {
      desktop.replaceLayout(remote.layout, 'sync');
      acceptSaved(remote, desktop.layout);
      return true;
    }
    if (desktop.syncedRevision === remote.revision) {
      return write(active, desktop.layout, remote.revision);
    }

    setConflict(remote);
    return false;
  }

  function pull(): Promise<boolean> {
    return enqueue(read);
  }

  function pushNow(): Promise<boolean> {
    clearTimer();
    return enqueue((active) => {
      if (deferred.value || conflict.value || resolving.value || !desktop.pendingSync)
        return Promise.resolve(false);
      if (!active.hasRead || desktop.syncedRevision === null) return read(active);
      return write(active, desktop.layout, desktop.syncedRevision);
    });
  }

  function schedulePush(): void {
    if (deferred.value || conflict.value || !enabled.value) return;
    if (status.value !== 'syncing') status.value = 'pending';
    clearTimer();
    timer = setTimeout(() => void pushNow(), DEBOUNCE_MS);
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') void pushNow();
    else void pull();
  }

  function onOnline(): void {
    void pull();
  }

  function start(): Promise<boolean> {
    if (session || !enabled.value) return Promise.resolve(false);
    session = {
      controller: new AbortController(),
      queue: Promise.resolve(),
      hasRead: false,
      userId: auth.userId,
      generation: auth.sessionGeneration,
    };
    if (deferred.value) status.value = 'deferred';
    stopMutations = desktop.onMutation(({ reason }) => {
      if (reason !== 'sync') schedulePush();
    });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', pushNow);
    window.addEventListener('online', onOnline);
    return pull();
  }

  /** 暂缓不更改基线或清除待同步标记；本机布局仍走正常保存。 */
  async function defer(): Promise<boolean> {
    if (
      !dialogOpen.value ||
      resolving.value ||
      !auth.isAuthenticated ||
      (!conflict.value && !deferred.value)
    )
      return false;
    dialogOpen.value = false;
    reviewToken++;
    reviewing.value = false;
    reviewFailed.value = false;
    changedInOtherTab.value = false;
    reviewUpdated.value = false;
    error.value = null;
    status.value = 'deferred';
    clearTimer();
    desktop.setLayoutSyncDeferred(true);
    try {
      await desktop.flush();
      return true;
    } catch {
      // 仍在当前会话保持暂停；不能向用户承诺刷新后也会暂停。
      return false;
    }
  }

  async function fetchComparable(active: SyncSession): Promise<RemoteLayout> {
    const remote = await meowvOSApi.layout.get(active.controller.signal);
    if (
      !remote ||
      !Number.isSafeInteger(remote.revision) ||
      remote.revision < 0 ||
      (remote.exists !== true && remote.exists !== false) ||
      (remote.exists
        ? !Array.isArray(remote.layout?.pages) || !remote.layout.pages.every(Array.isArray)
        : remote.layout !== null)
    ) {
      throw new Error(defaultT('sync.incompleteLayout'));
    }
    return remote;
  }

  /** 仅由用户打开或重试：联网/聚焦事件不会自动结束暂停，也不会自动覆盖。 */
  async function review(): Promise<boolean> {
    if (!deferred.value || reviewing.value || resolving.value) return false;
    const token = ++reviewToken;
    const generation = auth.sessionGeneration;
    const current = () =>
      token === reviewToken && generation === auth.sessionGeneration && deferred.value;
    dialogOpen.value = true;
    reviewing.value = true;
    reviewFailed.value = false;
    changedInOtherTab.value = false;
    reviewUpdated.value = false;
    error.value = null;
    try {
      if (!enabled.value && !(await auth.refreshProfile())) throw new Error('unverified');
      if (!current()) return false;
      const active = session;
      if (!active || !isCurrent(active)) throw new Error('no session');
      const changed = await desktop.deferredDraftChanged();
      if (!current() || !isCurrent(active)) return false;
      if (changed) {
        changedInOtherTab.value = reviewFailed.value = true;
        return false;
      }
      const remote = await fetchComparable(active);
      if (!current() || !isCurrent(active)) return false;
      active.hasRead = true;
      setConflict(remote);
      return true;
    } catch {
      if (current()) reviewFailed.value = true;
      return false;
    } finally {
      if (current()) reviewing.value = false;
    }
  }

  function resolve(strategy: SyncStrategy): Promise<boolean> {
    const active = session;
    if (
      !active ||
      !isCurrent(active) ||
      !dialogOpen.value ||
      resolving.value ||
      reviewing.value ||
      reviewFailed.value ||
      !conflict.value
    )
      return Promise.resolve(false);
    resolving.value = true;
    clearTimer();
    // 冲突意味着云端已有过布局，游客数据不再参与本次同步。
    guestLayout = null;
    return enqueue(async (active) => {
      const current = conflict.value;
      if (!current || (strategy === 'cloudOverwriteLocal' && !current.remote.layout)) return false;
      if (deferred.value && (await desktop.deferredDraftChanged())) {
        if (isCurrent(active)) changedInOtherTab.value = reviewFailed.value = true;
        return false;
      }
      if (!isCurrent(active)) return false;
      const local = desktop.layout;
      if (deferred.value && !layoutsEqual(local, current.local)) {
        setConflict(current.remote);
        reviewUpdated.value = true;
        return false;
      }
      if (strategy === 'cloudOverwriteLocal') {
        // 暂缓期间云端可能继续变化。只应用用户刚刚确认过的那一版。
        if (deferred.value) {
          const latest = await fetchComparable(active);
          const changed = await desktop.deferredDraftChanged();
          if (!isCurrent(active)) return false;
          if (changed) {
            changedInOtherTab.value = reviewFailed.value = true;
            return false;
          }
          if (
            latest.revision !== current.remote.revision ||
            !latest.exists ||
            !latest.layout ||
            !current.remote.layout ||
            !layoutsEqual(latest.layout, current.remote.layout) ||
            local !== desktop.layout
          ) {
            setConflict(latest);
            reviewUpdated.value = true;
            return false;
          }
        }
        if (!current.remote.layout) return false;
        desktop.replaceLayout(current.remote.layout, 'sync');
        acceptSaved(current.remote, desktop.layout);
        return true;
      }

      const saved = await write(active, local, current.remote.revision, false, true);
      if (saved && desktop.pendingSync) schedulePush();
      return saved;
    })
      .then((saved) => {
        if (isCurrent(active) && deferred.value && !saved && error.value) {
          reviewFailed.value = true;
          status.value = 'deferred';
        }
        return saved;
      })
      .finally(() => {
        if (isCurrent(active)) resolving.value = false;
      });
  }

  /**
   * 记录游客桌面，供本次登录后的首次读取判断是否上传。
   * 只保存副本，游客作用域后续的变化不影响本次登录。
   */
  function prepareGuest(layout: DesktopLayout | null): void {
    guestLayout = layout ? cloneLayout(layout) : null;
  }

  function stop(keepDeferredReview = false): void {
    session?.controller.abort();
    session = null;
    guestLayout = null;
    clearTimer();
    stopMutations?.();
    stopMutations = null;
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', pushNow);
    window.removeEventListener('online', onOnline);
    reviewToken++;
    reviewing.value = false;
    reviewUpdated.value = false;
    changedInOtherTab.value = false;
    resolving.value = false;
    error.value = null;
    if (keepDeferredReview && deferred.value) {
      reviewFailed.value = dialogOpen.value;
      status.value = 'deferred';
      return;
    }
    conflict.value = null;
    dialogOpen.value = false;
    reviewFailed.value = false;
    status.value = 'idle';
  }

  return {
    status,
    error,
    conflict,
    deferred,
    dialogOpen,
    resolving,
    reviewing,
    reviewFailed,
    reviewUpdated,
    changedInOtherTab,
    start,
    stop,
    pull,
    defer,
    review,
    resolve,
    prepareGuest,
  };
});
