import { ApiClient, resolveApiBaseUrl, setApiClient } from '@/core/api/client'
import { studioApi } from '@/core/api/endpoints'
import { clearSessionToken, getSessionToken } from '@/core/api/session'
import { HydrationCoordinator } from '@/core/storage/hydration'
import { normalizeServerOrigin, type StorageScope } from '@/core/storage/namespace'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { createStorage, type AsyncStorage } from '@/core/storage/storage'
import { isCapabilityEnabled } from './capability'
import { capabilityGate, featureApps } from './registry'
import { configureProviders } from '@/features/providers'
import { useAuthStore } from '@/features/account'
import type { HealthResponse } from '@/core/api/types'

/**
 * Application bootstrap. Order is the contract:
 *   1. storage backend + scope (origin, userId) are decided before any read;
 *   2. hydration runs under a generation token so a scope change mid-read cannot clobber data;
 *   3. the API client is created and installed, then providers are configured with it;
 *   4. feature setup hooks run for enabled capabilities;
 *   5. the health probe is last and non-fatal.
 * The router is created by `main.ts` only after this resolves.
 */
export interface BootstrapResult {
  api: ApiClient
  storage: AsyncStorage | null
  scopedStorage: ScopedStorage | null
  /** Anonymous namespace used for credentials while no user id is known. */
  tokenStorage: ScopedStorage | null
  hydration: HydrationCoordinator
  scope: StorageScope
  storageErrorMessage: string | null
  health: HealthResponse | null
  healthErrorMessage: string | null
}

export interface BootstrapOptions {
  /** Signed-in user id, or `null` for the anonymous namespace. */
  userId?: string | null
  /** Overrides the configured API base; used by tests. */
  apiBaseUrl?: string
  /** Skips the non-fatal health probe. */
  skipHealthCheck?: boolean
  /** Injectable storage for tests. */
  storageOverride?: AsyncStorage
}

function readConfiguredApiBase(): string | undefined {
  const fromEnv = import.meta.env.VITE_API_URL
  return typeof fromEnv === 'string' && fromEnv !== '' ? fromEnv : undefined
}

export async function bootstrap(options: BootstrapOptions = {}): Promise<BootstrapResult> {
  const apiBaseUrl =
    options.apiBaseUrl ??
    resolveApiBaseUrl(
      readConfiguredApiBase(),
      typeof window === 'undefined' ? undefined : window.location,
    )

  // --- 1. storage ---------------------------------------------------------
  let storage: AsyncStorage | null = options.storageOverride ?? null
  let storageErrorMessage: string | null = null
  if (!storage) {
    try {
      storage = createStorage()
    } catch (error) {
      storageErrorMessage = error instanceof Error ? error.message : '本地存储不可用。'
    }
  }

  // --- 2. scope -----------------------------------------------------------
  const scope: StorageScope = {
    serverOrigin: normalizeServerOrigin(apiBaseUrl),
    userId: options.userId ?? null,
  }
  const scopedStorage = storage ? new ScopedStorage(storage, scope) : null
  const tokenStorage = storage
    ? new ScopedStorage(storage, { serverOrigin: scope.serverOrigin, userId: null })
    : null

  // --- 3. hydration -------------------------------------------------------
  // Credentials live in the anonymous namespace: the user id that scopes data is only known
  // after login. Hydrate the auth store under the same generation token as the scope read.
  const auth = useAuthStore()
  if (tokenStorage) auth.bind(tokenStorage)
  const hydration = new HydrationCoordinator()
  if (scopedStorage) {
    await hydration.hydrate(
      scope,
      async (signal) => {
        if (signal.aborted) return null
        await Promise.all([scopedStorage.keys(), auth.hydrate()])
        return true
      },
      () => undefined,
    )
  } else {
    await auth.hydrate()
  }

  // --- 4. API -------------------------------------------------------------
  const api = new ApiClient({
    baseUrl: apiBaseUrl,
    getToken: getSessionToken,
    onUnauthorized: () => {
      // clearSession persists the empty record under the auth key and clears the token bridge.
      void auth.clearSession()
      clearSessionToken()
    },
  })
  setApiClient(api)
  configureProviders()

  // --- 5. feature setup ---------------------------------------------------
  for (const feature of featureApps) {
    const gate = capabilityGate(feature.capability)
    if (gate !== undefined && !isCapabilityEnabled(gate)) continue
    await feature.setup?.()
  }

  // --- 6. health (non-fatal) ----------------------------------------------
  let health: HealthResponse | null = null
  let healthErrorMessage: string | null = null
  if (!options.skipHealthCheck) {
    try {
      health = await studioApi.health()
    } catch (error) {
      healthErrorMessage = error instanceof Error ? error.message : '健康检查失败。'
    }
  }

  return {
    api,
    storage,
    scopedStorage,
    tokenStorage,
    hydration,
    scope,
    storageErrorMessage,
    health,
    healthErrorMessage,
  }
}
