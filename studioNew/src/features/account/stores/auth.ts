import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ApiError, studioApi } from '@/core/api'
import { setSessionToken } from '@/core/api/session'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import type {
  AuthCapabilities,
  AuthSession,
  RegisterOutcome,
  SessionInfo,
  UserProfile,
} from '@/core/api/types'

/**
 * 会话状态。
 *
 * token 保存在**未登录**命名空间中，因为划分数据命名空间的 userId 只有登录后才已知。
 * 登录后暴露 `userId`，应用即可把各数据存储重绑到该用户的命名空间，
 * 切换账号不会看到他人的布局。
 *
 * 当前 Bearer token 收到 401 时，API 客户端会清除会话。
 */

// 由 bootstrap 存入匿名命名空间。401 时 API 客户端调用 `clearSession()`，
// 在此持久化空记录，避免刷新后恢复已撤销的会话。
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
  /** `profile.avatar_url` 的原始路径；不可直接放入 `<img src>`（需要 Bearer）。 */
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
    // 之前的 store 实例可能在内存桥中留下 token。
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
      // 不恢复已过期的会话：否则界面会显示一帧“已登录”，随后被首个 401 弹回。
      if (expiry > Date.now()) {
        token.value = saved.token
        expiresAt.value = saved.expiresAt
        profile.value = saved.profile
        setSessionToken(saved.token)
      }
    }

    hydrated.value = true
  }

  /** 读取 `/auth/config`；注册页由这些服务端能力控制。 */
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

  /** 应用登录/注册成功后的会话并持久化。 */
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
    // API 客户端已把错误信封解析到 ApiError.message。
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
      // token 已撤销也要清除本地状态；服务端调用尽力而为。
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

  /** 为沿用原 store 名称的调用点保留的别名。 */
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

  async function resendVerification(email: string): Promise<boolean> {
    return (
      (await run(async () => {
        await studioApi.auth.resendVerification(email)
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
      // 账号已在服务端删除；若等下一次 401，角落里会一直显示已登录态的头像，
      // 直到用户点击才更新。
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
    bind,
    hydrate,
    persist,
    fetchCapabilities,
    clearSession,
    login,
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
