import { eraseLocalFileData } from '@/core/files/localData';
import { useNotesStore } from '@/features/notes';
import { ref, shallowRef, watch } from 'vue';
import { ApiClient, resolveApiBaseUrl, setApiClient, meowvOSApi } from '@/core/api';
import { HydrationCoordinator } from '@/core/storage/hydration';
import { normalizeServerOrigin } from '@/core/storage/namespace';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  classifyStorageError,
  createStorage,
  type AsyncStorage,
  type StorageStatus,
} from '@/core/storage/storage';
import { useAuthStore } from '@/features/account';
import { useControlCenterStore } from '@/features/control-center';
import { usePreferencesStore } from '@/features/preferences';
import { useDesktopStore, useWidgetCenterStore } from '@/features/desktop';
import { useSyncStore } from '@/features/layout-sync';
import { useMediaStore } from '@/features/media';
import { useWallpaperStore } from '@/features/wallpaper';

import type { BootstrapResult } from '@/contracts/boot';

const STARTUP_PROFILE_TIMEOUT_MS = 5_000;

interface BootstrapOptions {
  apiBaseUrl?: string;
  storageOverride?: AsyncStorage;
  reportProgress?: (milestone: 'account' | 'layout') => void;
}

export async function bootstrap(options: BootstrapOptions = {}): Promise<BootstrapResult> {
  const apiBaseUrl =
    options.apiBaseUrl ?? resolveApiBaseUrl(import.meta.env.VITE_API_URL, window.location);
  if (new URL(apiBaseUrl, window.location.origin).origin !== window.location.origin)
    throw new Error('MeowvOS requires a same-origin API for its browser session.');
  const serverOrigin = normalizeServerOrigin(apiBaseUrl);
  const storage = options.storageOverride ?? createStorage();
  const auth = useAuthStore();
  const desktop = useDesktopStore();
  const widgetCenter = useWidgetCenterStore();
  const controlCenter = useControlCenterStore();
  const notes = useNotesStore();
  const settings = usePreferencesStore();
  const wallpaper = useWallpaperStore();
  const sync = useSyncStore();
  const media = useMediaStore();
  const hydration = new HydrationCoordinator();
  const scopeReady = ref(false);
  const visitor = new ScopedStorage(storage, { serverOrigin, userId: null });
  const scopeKey = ref(0);
  const storageStatus = ref<StorageStatus>(storage.status ?? 'available');
  const storageError = ref(storageStatus.value !== 'available');
  const scopeStorage = shallowRef<ScopedStorage | null>(null);

  /** 运行期写入失败也要归类，避免把“未持久化”当成成功。 */
  function markStorageFailure(settled?: PromiseSettledResult<unknown>): void {
    const reason = settled && settled.status === 'rejected' ? settled.reason : undefined;
    storageStatus.value = reason === undefined ? 'unavailable' : classifyStorageError(reason);
    storageError.value = true;
  }
  let previousWrite = Promise.resolve();
  let scopeStorageAvailable = false;

  setApiClient(
    new ApiClient({
      baseUrl: apiBaseUrl,
      getUserId: () => auth.userId,
      getSessionGeneration: () => (auth.isAuthenticated ? auth.sessionGeneration : null),
      onUnauthorized: auth.clearSession,
    }),
  );

  auth.bind(visitor, async (id) => {
    await previousWrite;
    const target = new ScopedStorage(storage, { serverOrigin, userId: id });
    await Promise.all([settings.readStorage(target), wallpaper.read(target)]);
    // 删除账号时同步清除独立 IndexedDB 中的便笺、阅读记录和本地文件句柄。
    await Promise.all([
      notes.eraseScope(target.keyOf('meowv-os-desktop-notes')),
      eraseLocalFileData(target),
      target.clear(),
    ]);
  });
  const profile = new AbortController();
  const profileTimeout = window.setTimeout(() => profile.abort(), STARTUP_PROFILE_TIMEOUT_MS);
  try {
    await auth.hydrate(profile.signal);
  } finally {
    window.clearTimeout(profileTimeout);
  }
  options.reportProgress?.('account');

  settings.bindRemote(
    meowvOSApi.user.preferences,
    meowvOSApi.user.putPreferences,
    () =>
      scopeStorageAvailable &&
      scopeReady.value &&
      auth.isVerified &&
      !!auth.userId &&
      scopeStorage.value?.scope.userId === auth.userId,
  );

  async function restoreScope(userId: string | null): Promise<void> {
    if (scopeReady.value) {
      previousWrite = Promise.allSettled([
        desktop.flush(),
        widgetCenter.flush(),
        controlCenter.flush(),
        settings.flushLocalWrites(),
        media.flushMemory(),
      ]).then((writes) => {
        if (writes.some((write) => write.status === 'rejected'))
          markStorageFailure(writes.find((write) => write.status === 'rejected'));
      });
    }
    media.restoreMemory(null);
    widgetCenter.restoreStorage(null, null);
    controlCenter.restoreStorage(null, undefined);
    notes.bindScope(null);
    scopeReady.value = false;
    scopeStorage.value = null;
    sync.stop();
    settings.stopRemote();
    wallpaper.resetScope();

    const scope = { serverOrigin, userId };
    const target = new ScopedStorage(storage, scope);
    const result = await hydration.hydrate(
      scope,
      async () => {
        await previousWrite;
        return Promise.all([
          desktop.readStorage(target),
          settings.readStorage(target),
          wallpaper.read(target).catch(() => null),
          media.readMemory(target).catch(() => null),
        ]);
      },
      ([layout, preferences, storedWallpaper, playback]) => {
        media.restoreMemory(target, playback);
        // 结构化偏好先恢复，其他 store 从这里读取自己的同步数据。
        settings.restoreStorage(target, preferences);
        desktop.restoreStorage(target, layout);
        widgetCenter.restoreStorage(target, undefined);
        controlCenter.restoreStorage(target, undefined);
        wallpaper.restore(target, storedWallpaper);
      },
    );
    if (result.status === 'superseded') return;
    scopeStorageAvailable = result.status === 'applied';
    scopeStorage.value = scopeStorageAvailable ? target : null;
    if (result.status === 'failed') {
      markStorageFailure();
      settings.restoreStorage(null, null);
      desktop.restoreStorage(null, null);
      widgetCenter.restoreStorage(null, undefined);
      controlCenter.restoreStorage(null, undefined);
      wallpaper.restore(null, null);
    }
    if (userId && result.status === 'applied') {
      // 先读游客分区，让紧随其后的 sync.start() 首次读取就知道该不该上传游客桌面。
      const guest = await desktop.readStorage(visitor).catch(() => null);
      if (scopeStorage.value !== target) return;
      sync.prepareGuest(guest && guest.pendingSync !== false ? guest.layout : null);
    }
    notes.bindScope(target.keyOf('meowv-os-desktop-notes'));
    scopeKey.value++;
    scopeReady.value = true;
    void wallpaper.refreshDailyDefault((signal) => meowvOSApi.wallpaper.bingDaily(signal));
    if (userId && result.status === 'applied') {
      void settings.pullRemote();
    }
  }

  // 本地恢复后，仅在同一账号的云偏好提交完成时刷新各功能的运行态。
  const stopPreferencesWatch = watch(
    () => settings.preferenceSyncing,
    (syncing) => {
      const target = scopeStorage.value;
      if (
        syncing ||
        !scopeReady.value ||
        !target ||
        !auth.isVerified ||
        settings.preferenceError ||
        settings.preferenceConflict ||
        settings.preferencePending
      )
        return;
      desktop.applySyncedShortcuts(target);
      widgetCenter.applySyncedWidgets(target);
      controlCenter.applySyncedControls(target);
      wallpaper.applySyncedWallpaper(target);
    },
  );
  const stopScopeWatch = watch(
    () => auth.userId,
    (userId) => void restoreScope(userId),
    { flush: 'sync' },
  );
  const stopSyncWatch = watch(
    () => scopeReady.value && auth.isVerified,
    (ready) => {
      if (ready && scopeStorageAvailable) void sync.start();
      else sync.stop(scopeReady.value && auth.isAuthenticated);
    },
    { flush: 'sync' },
  );
  await restoreScope(auth.userId);
  options.reportProgress?.('layout');

  function flushLayout(): void {
    if (!scopeReady.value) return;
    for (const write of [
      desktop.flush(),
      widgetCenter.flush(),
      controlCenter.flush(),
      settings.flushLocalWrites(),
      media.flushMemory(),
    ]) {
      void write.catch((error: unknown) =>
        markStorageFailure({ status: 'rejected', reason: error }),
      );
    }
  }

  window.addEventListener('pagehide', flushLayout);
  async function refreshAccountData(): Promise<void> {
    const target = scopeStorage.value;
    if (!target || !auth.isAuthenticated || !scopeReady.value) return;
    if (
      (await auth.refreshProfile()) &&
      !disposed &&
      target === scopeStorage.value &&
      auth.userId === target.scope.userId
    )
      await settings.pullRemote();
  }

  window.addEventListener('online', refreshAccountData);
  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') flushLayout();
    else refreshAccountData();
  }

  document.addEventListener('visibilitychange', onVisibilityChange);

  let disposed = false;
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('pagehide', flushLayout);
    window.removeEventListener('online', refreshAccountData);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    stopPreferencesWatch();
    settings.stopRemote();
    stopScopeWatch();
    stopSyncWatch();
    sync.stop();
  }

  return { scopeReady, scopeKey, storageError, storageStatus, scopeStorage, dispose };
}
