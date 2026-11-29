import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ApiError, studioApi } from '@/core/api'
import { setSessionToken } from '@/core/api/session'
import type { ScopedStorage } from '@/core/storage'
import type { AuthSession, RegisterOutcome, SessionInfo } from '@/features/account/auth/types'
import type { AuthCapabilities, UserProfile } from '@/core/api/types'

/**
 * Session state.
 *
 * The token is stored in the *signed-out* namespace because the user id that scopes the data
 * namespace is only known after login. Once signed in, `userId` is exposed so the app can rebind
 * its data stores to the user's namespace — switching accounts cannot show another account's layout.
 *
 * The API client clears the session when the current bearer token receives a 401.
 */

// Stored in the anonymous namespace by bootstrap. On 401 the API client calls `clearSession()`,
// which persists an empty record here, so a revoked session cannot be restored on reload.
const LOGICAL_KEY = 'auth'

interface PersistedAuth {
  version: 1
  token: string | null
  expiresAt: string | null
  profile: UserProfile | null
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(null)
  const expiresAt = ref<string | null>(null)
  const profile = ref<UserProfile | null>(null)
  const capabilities = ref<AuthCapabilities | null>(null)
  const capabilitiesError = ref(false)
  const lastError = ref<string | null>(null)
  const lastErrorCode = ref<string | null>(null)
  const busy = ref(false)
  const hydrated = ref(false)

  let storage: ScopedStorage | null = null
  let sessionGeneration = 0

  const isAuthenticated = computed(() => token.value !== null && profile.value !== null)
  const userId = computed(() => profile.value?.id ?? null)
  const isAdmin = computed(() => profile.value?.role === 'admin')
  /** Raw avatar path from `profile.avatar_url`; never put this into `<img src>` (needs Bearer). */
  const avatarUrl = computed(() => studioApi.user.avatarUrl(profile.value ?? undefined))

  function bind(target: ScopedStorage): void {
    storage = target
  }

  async function persist(): Promise<void> {
    if (!storage) return
    const payload: PersistedAuth = {
      version: 1,
      token: token.value,
      expiresAt: expiresAt.value,
      profile: profile.value,
    }
    await storage.setJson(LOGICAL_KEY, payload)
  }

  async function hydrate(): Promise<void> {
    // A previous store instance may have left a token in the in-memory bridge.
    setSessionToken(null)
    if (!storage) {
      hydrated.value = true
      return
    }

    const saved = await storage.getJson<PersistedAuth>(LOGICAL_KEY, (raw, error) => {
      console.warn('[auth] discarding corrupt session record', { length: raw.length, error })
    })

    if (saved?.token && saved.profile?.id) {
      const expiry = saved.expiresAt ? Date.parse(saved.expiresAt) : Number.NaN
      // Do not restore an already expired session: the UI would look signed in for one frame and
      // then bounce on the first 401.
      if (expiry > Date.now()) {
        token.value = saved.token
        expiresAt.value = saved.expiresAt
        profile.value = saved.profile
        setSessionToken(saved.token)
      }
    }

    hydrated.value = true
  }

  /** Reads `/auth/config`; the register tab is gated by these server capabilities. */
  async function fetchCapabilities(): Promise<AuthCapabilities | null> {
    capabilitiesError.value = false
    try {
      const value = await studioApi.auth.config()
      capabilities.value = value
      return value
    } catch {
      capabilitiesError.value = true
      return null
    }
  }

  /** Applies a successful login/register session and persists it. */
  function applySession(session: AuthSession): void {
    sessionGeneration++
    token.value = session.token
    expiresAt.value = session.expires_at
    profile.value = session.user
    lastError.value = null
    setSessionToken(session.token)
    void persist().catch(() => {})
  }

  async function clearSession(): Promise<void> {
    sessionGeneration++
    busy.value = false
    token.value = null
    expiresAt.value = null
    profile.value = null
    setSessionToken(null)
    await persist()
  }

  function describeError(error: unknown): string {
    // The API error envelope is already parsed by the client into ApiError.message.
    return error instanceof Error ? error.message : '操作失败，请稍后重试。'
  }

  async function run<T>(operation: () => Promise<T>): Promise<T | null> {
    const generation = sessionGeneration
    busy.value = true
    lastError.value = null
    lastErrorCode.value = null
    try {
      const result = await operation()
      return generation === sessionGeneration ? result : null
    } catch (error) {
      if (generation === sessionGeneration) {
        lastError.value = describeError(error)
        lastErrorCode.value = error instanceof ApiError ? error.code ?? null : null
      }
      return null
    } finally {
      if (generation === sessionGeneration) busy.value = false
    }
  }

  async function login(identifier: string, password: string): Promise<boolean> {
    const session = await run(() => studioApi.auth.login(identifier, password))
    if (!session) return false
    applySession(session)
    return true
  }

  function acceptExternalSession(session: AuthSession): boolean {
    if (isAuthenticated.value) return false
    applySession(session)
    return true
  }

  async function register(username: string, email: string, password: string): Promise<RegisterOutcome | null> {
    const outcome = await run(() => studioApi.auth.register(username, email, password))
    if (!outcome) return null

    if (outcome.token && outcome.user) {
      applySession({ token: outcome.token, expires_at: outcome.expires_at ?? '', user: outcome.user })
    }
    return outcome
  }

  async function logout(): Promise<void> {
    const generation = sessionGeneration
    try {
      if (token.value) await studioApi.auth.logout()
    } catch {
      // A revoked token still clears local state; the server call is best-effort.
    }
    if (generation === sessionGeneration) await clearSession()
  }

  async function verifyEmail(verifyToken: string): Promise<boolean> {
    const result = await run(() => studioApi.auth.verifyEmail(verifyToken))
    if (!result) return false
    if (token.value && result.user?.id === userId.value) {
      profile.value = result.user
      await persist()
    }
    return true
  }

  /** Alias retained for call sites that used the original store's name. */
  async function forgotPassword(email: string): Promise<boolean> {
    return (
      (await run(async () => {
        await studioApi.auth.forgotPassword(email)
        return true
      })) === true
    )
  }

  async function resetPassword(resetToken: string, newPassword: string): Promise<boolean> {
    return (
      (await run(async () => {
        await studioApi.auth.resetPassword(resetToken, newPassword)
        return true
      })) === true
    )
  }

  async function resendVerification(): Promise<boolean> {
    return (
      (await run(async () => {
        await studioApi.auth.resendVerification()
        return true
      })) === true
    )
  }

  async function refreshProfile(): Promise<boolean> {
    const result = await run(() => studioApi.user.profile())
    if (!result) return false
    profile.value = result
    await persist()
    return true
  }

  async function updateProfile(payload: { username?: string; email?: string }): Promise<boolean> {
    const result = await run(() => studioApi.user.updateProfile(payload))
    if (!result) return false
    profile.value = result
    await persist()
    return true
  }

  async function changePassword(currentPassword: string, newPassword: string): Promise<boolean> {
    return (
      (await run(async () => {
        await studioApi.user.changePassword(currentPassword, newPassword)
        return true
      })) === true
    )
  }

  async function deleteAccount(password: string): Promise<boolean> {
    const ok = await run(async () => {
      await studioApi.user.deleteAccount(password)
      return true
    })
    if (ok) {
      // The account is gone server-side; waiting for the next 401 would leave a signed-in-looking
      // avatar in the corner until the user clicks something.
      await clearSession()
    }
    return ok === true
  }

  async function uploadAvatar(file: File): Promise<boolean> {
    const owner = userId.value
    const result = await run(() => studioApi.user.uploadAvatar(file))
    if (!result || owner !== userId.value) return false
    if (profile.value) {
      profile.value = { ...profile.value, avatar_url: result.avatar_url }
      await persist()
    }
    return true
  }

  async function removeAvatar(): Promise<boolean> {
    const owner = userId.value
    const result = await run(async () => {
      await studioApi.user.removeAvatar()
      return true
    })
    if (!result || !profile.value || owner !== userId.value) return false
    profile.value = { ...profile.value, avatar_url: null }
    await persist()
    return true
  }

  async function listSessions(): Promise<SessionInfo[]> {
    const result = await run(() => studioApi.user.sessions())
    return result ?? []
  }

  async function revokeOtherSessions(): Promise<boolean> {
    return (
      (await run(async () => {
        await studioApi.user.revokeSessions()
        return true
      })) === true
    )
  }

  return {
    token,
    expiresAt,
    profile,
    capabilities,
    capabilitiesError,
    avatarUrl,
    lastError,
    lastErrorCode,
    busy,
    hydrated,
    isAuthenticated,
    userId,
    isAdmin,
    bind,
    hydrate,
    persist,
    fetchCapabilities,
    clearSession,
    login,
    acceptExternalSession,
    register,
    logout,
    verifyEmail,
    forgotPassword,
    resetPassword,
    resendVerification,
    refreshProfile,
    updateProfile,
    changePassword,
    deleteAccount,
    uploadAvatar,
    removeAvatar,
    listSessions,
    revokeOtherSessions,
  }
})
