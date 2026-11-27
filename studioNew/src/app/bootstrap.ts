import { ref, watch, type Ref } from 'vue'
import { ApiClient, resolveApiBaseUrl, setApiClient, studioApi } from '@/core/api'
import { getSessionToken } from '@/core/api/session'
import { HydrationCoordinator } from '@/core/storage/hydration'
import { normalizeServerOrigin } from '@/core/storage/namespace'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { createStorage, type AsyncStorage } from '@/core/storage/storage'
import { useAuthStore } from '@/features/account'
import { useDesktopStore, useSettingsStore } from '@/features/desktop'
import { useSyncStore } from '@/features/layout-sync'
import { configureProviders } from '@/features/providers'
import { isCapabilityEnabled } from './capability'
import { capabilityGate, featureApps } from './registry'

export interface BootstrapResult {
  scopeReady: Ref<boolean>
  scopeKey: Ref<number>
  storageError: Ref<boolean>
}

interface BootstrapOptions {
  apiBaseUrl?: string
  storageOverride?: AsyncStorage
}

export async function bootstrap(options: BootstrapOptions = {}): Promise<BootstrapResult> {
  const apiBaseUrl = options.apiBaseUrl ?? resolveApiBaseUrl(import.meta.env.VITE_API_URL, window.location)
  const serverOrigin = normalizeServerOrigin(apiBaseUrl)
  const storage = options.storageOverride ?? createStorage()
  const auth = useAuthStore()
  const desktop = useDesktopStore()
  const settings = useSettingsStore()
  const sync = useSyncStore()
  const hydration = new HydrationCoordinator()
  const scopeReady = ref(false)
  const scopeKey = ref(0)
  const storageError = ref(storage.kind === 'memory')
  let previousWrite = Promise.resolve()
  let scopeStorageAvailable = false

  setApiClient(new ApiClient({
    baseUrl: apiBaseUrl,
    getToken: getSessionToken,
    onUnauthorized: () => { void auth.clearSession().catch(() => {}) },
  }))
  configureProviders()

  // Restoring credentials first is what selects the correct layout on a signed-in reload.
  auth.bind(new ScopedStorage(storage, { serverOrigin, userId: null }))
  try {
    await auth.hydrate()
  } catch {
    storageError.value = true
  }

  settings.bindRemote(
    async (signal) => (await studioApi.user.preferences(signal)).preferences,
    async (preferences, signal) => { await studioApi.user.updatePreferences(preferences, signal) },
    () => scopeStorageAvailable && scopeReady.value && auth.isAuthenticated,
  )

  async function restoreScope(userId: string | null): Promise<void> {
    if (scopeReady.value) {
      previousWrite = desktop.flush().catch(() => { storageError.value = true })
    }
    scopeReady.value = false
    sync.stop()
    settings.stopRemote()

    const scope = { serverOrigin, userId }
    const target = new ScopedStorage(storage, scope)
    const result = await hydration.hydrate(
      scope,
      async () => {
        await previousWrite
        return Promise.all([desktop.readStorage(target), settings.readStorage(target)])
      },
      ([layout, preferences]) => {
        desktop.restoreStorage(target, layout)
        settings.restoreStorage(target, preferences)
      },
    )
    if (result.status === 'superseded') return
    scopeStorageAvailable = result.status === 'applied'
    if (result.status === 'failed') {
      storageError.value = true
      desktop.restoreStorage(null, null)
      settings.restoreStorage(null, null)
    }
    scopeKey.value++
    scopeReady.value = true
    if (userId && result.status === 'applied') void settings.pullRemote()
  }

  async function startFeatures(): Promise<void> {
    for (const feature of featureApps) {
      const gate = capabilityGate(feature.capability)
      if (gate === undefined || isCapabilityEnabled(gate)) await feature.setup?.()
    }
  }

  watch(() => auth.userId, (userId) => void restoreScope(userId), { flush: 'sync' })
  watch(
    () => scopeReady.value && auth.isAuthenticated && auth.profile?.email_verified,
    (ready) => {
      if (ready && scopeStorageAvailable) void sync.start()
      else sync.stop()
    },
    { flush: 'sync' },
  )
  await restoreScope(auth.userId)
  await startFeatures()

  function flushLayout(): void {
    if (scopeReady.value) void desktop.flush().catch(() => { storageError.value = true })
  }

  window.addEventListener('pagehide', flushLayout)
  window.addEventListener('online', () => { void settings.pullRemote() })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushLayout()
  })

  return { scopeReady, scopeKey, storageError }
}
