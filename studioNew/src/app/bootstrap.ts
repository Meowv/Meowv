import { ref, shallowRef, watch } from 'vue'
import { ApiClient, resolveApiBaseUrl, setApiClient, studioApi } from '@/core/api'
import { HydrationCoordinator } from '@/core/storage/hydration'
import { normalizeServerOrigin } from '@/core/storage/namespace'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { createStorage, type AsyncStorage } from '@/core/storage/storage'
import { useAuthStore } from '@/features/account'
import { usePreferencesStore } from '@/features/preferences'
import { useDesktopStore } from '@/features/desktop'
import { useSyncStore } from '@/features/layout-sync'
import { requestConfirm } from '@/shared/composables/useConfirm'
import { clearWallpaperAssets, clearWallpaperFolder, useWallpaperStore } from '@/features/wallpaper'
import type { DesktopLayout } from '@/domain/desktop'

import type { BootstrapResult } from '@/contracts/boot'

interface BootstrapOptions {
  apiBaseUrl?: string
  storageOverride?: AsyncStorage
}

export async function bootstrap(options: BootstrapOptions = {}): Promise<BootstrapResult> {
  const apiBaseUrl = options.apiBaseUrl ?? resolveApiBaseUrl(import.meta.env.VITE_API_URL, window.location)
  if (new URL(apiBaseUrl, window.location.origin).origin !== window.location.origin)
    throw new Error('Studio requires a same-origin API for its browser session.')
  const serverOrigin = normalizeServerOrigin(apiBaseUrl)
  const storage = options.storageOverride ?? createStorage()
  const auth = useAuthStore()
  const desktop = useDesktopStore()
  const settings = usePreferencesStore()
  const wallpaper = useWallpaperStore()
  const sync = useSyncStore()
  const hydration = new HydrationCoordinator()
  const scopeReady = ref(false)
  const guestLayout = shallowRef<DesktopLayout | null>(null)
  const visitor = new ScopedStorage(storage, { serverOrigin, userId: null })
  const scopeKey = ref(0)
  const storageError = ref(storage.kind === 'memory')
  const scopeStorage = shallowRef<ScopedStorage | null>(null)
  let previousWrite = Promise.resolve()
  let scopeStorageAvailable = false

  setApiClient(new ApiClient({
    baseUrl: apiBaseUrl,
    getUserId: () => auth.userId,
    getSessionGeneration: () => auth.isAuthenticated ? auth.sessionGeneration : null,
    onUnauthorized: auth.clearSession,
  }))

  auth.bind(visitor, async id => {
    await previousWrite
    const target = new ScopedStorage(storage, { serverOrigin, userId: id })
    await Promise.all([settings.readStorage(target), wallpaper.read(target)])
    await Promise.all([
      target.clear(), clearWallpaperAssets(target), clearWallpaperFolder(target.keyOf('wallpaper-folder')),
    ])
  })
  await auth.hydrate()

  settings.bindRemote(
    studioApi.user.preferences,
    studioApi.user.putPreferences,
    () => scopeStorageAvailable && scopeReady.value && auth.isAuthenticated,
  )

  async function restoreScope(userId: string | null): Promise<void> {
    if (scopeReady.value) {
      previousWrite = desktop.flush().catch(() => { storageError.value = true })
    }
    scopeReady.value = false
    guestLayout.value = null
    scopeStorage.value = null
    sync.stop()
    settings.stopRemote()
    wallpaper.resetScope()

    const scope = { serverOrigin, userId }
    const target = new ScopedStorage(storage, scope)
    const result = await hydration.hydrate(
      scope,
      async () => {
        await previousWrite
        return Promise.all([desktop.readStorage(target), settings.readStorage(target), wallpaper.read(target).catch(() => null)])
      },
      ([layout, preferences, storedWallpaper]) => {
        desktop.restoreStorage(target, layout)
        settings.restoreStorage(target, preferences)
        wallpaper.restore(target, storedWallpaper, preferences?.backgroundImage)
      },
    )
    if (result.status === 'superseded') return
    scopeStorageAvailable = result.status === 'applied'
    scopeStorage.value = scopeStorageAvailable ? target : null
    if (result.status === 'failed') {
      storageError.value = true
      desktop.restoreStorage(null, null)
      settings.restoreStorage(null, null)
      wallpaper.restore(null, null)
    }
    scopeKey.value++
    scopeReady.value = true
    if (userId && result.status === 'applied') {
      const guest = await desktop.readStorage(visitor).catch(() => null)
      if (scopeStorage.value === target && guest?.pendingSync) guestLayout.value = guest.layout
      if (scopeStorage.value === target) void settings.pullRemote()
    }
  }

  watch(() => auth.userId, (userId) => void restoreScope(userId), { flush: 'sync' })
  watch(
    () => scopeReady.value && auth.isAuthenticated,
    (ready) => {
      if (ready && scopeStorageAvailable) void sync.start()
      else sync.stop()
    },
    { flush: 'sync' },
  )
  await restoreScope(auth.userId)

  watch(
    [() => settings.backgroundImage, () => settings.preferenceSyncing, scopeReady, scopeStorage],
    async ([, syncing, ready, target]) => {
      if (!ready || syncing || !target || !wallpaper.state.awaitingLegacy) return
      try {
        const saved = await settings.readStorage(target)
        if (scopeStorage.value === target && scopeReady.value) await wallpaper.importRemoteLegacy(saved?.remoteBackground)
      } catch {
        storageError.value = true
      }
    },
    { immediate: true },
  )

  async function bringGuestLayout(): Promise<boolean> {
    const target = scopeStorage.value
    const guest = guestLayout.value
    if (!target || !guest || !auth.isAuthenticated) return false
    if (!await sync.pull() || scopeStorage.value !== target || desktop.syncedRevision === null) return false
    const revision = desktop.syncedRevision
    const confirmed = await requestConfirm({
      title: settings.t('sync.bringGuest'),
      message: settings.t(revision === 0 ? 'sync.bringGuestEmpty' : 'sync.bringGuestReplace'),
      confirmLabel: settings.t('sync.bringGuest'),
      cancelLabel: settings.t('common.cancel'),
      tone: revision === 0 ? 'default' : 'danger',
    })
    return confirmed && scopeStorage.value === target ? sync.importGuest(guest, revision) : false
  }

  function flushLayout(): void {
    if (scopeReady.value) void desktop.flush().catch(() => { storageError.value = true })
  }

  window.addEventListener('pagehide', flushLayout)
  function refreshAccountData(): void {
    if (!auth.isAuthenticated || !scopeReady.value) return
    void settings.pullRemote()
    void auth.refreshProfile()
  }

  window.addEventListener('online', refreshAccountData)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushLayout()
    else refreshAccountData()
  })

  return { scopeReady, scopeKey, storageError, scopeStorage, guestLayout, bringGuestLayout }
}
