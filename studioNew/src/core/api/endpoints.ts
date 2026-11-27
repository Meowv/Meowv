/**
 * The only module allowed to contain backend paths.
 *
 * Feature code must call `studioApi.*` instead of assembling URLs. All methods unwrap the
 * client's `ApiResponse` and return the payload directly, so a migration of the data layer does
 * not leak into stores or components.
 */
import { getApiClient, originOfBase, STUDIO_API_PATH } from './client'
import { ApiError } from './errors'
import type {
  AdminSessionsResult,
  AdminStats,
  AdminUsersResult,
  AuthCapabilities,
  AuthSession,
  AvatarUploadResult,
  HealthResponse,
  Preferences,
  PreferencesEnvelope,
  RegisterOutcome,
  RevokeSessionsResult,
  SessionInfo,
  SetRoleResult,
  UserProfile,
  VerifyEmailResult,
} from './types'
import type { DesktopLayout } from '@/types/desktop'
import type { RemoteLayout } from './types'

/** Studio prefix and the out-of-prefix health probe. */
export const STUDIO_PREFIX = STUDIO_API_PATH
export const HEALTH_PATH = '/api/health'

function path(suffix: string): string {
  return `${STUDIO_PREFIX}${suffix}`
}

function legacyBase(): string {
  return (import.meta.env.VITE_LEGACY_API_BASE ?? '').trim()
}

export const studioApi = {
  // -------------------------------------------------------------------------
  // Health
  // -------------------------------------------------------------------------
  async health(signal?: AbortSignal): Promise<{ status: string }> {
    const client = getApiClient()
    const response = await client.get<HealthResponse>(HEALTH_PATH, {
      anonymous: true,
      signal,
      baseOverride: originOfBase(client.base),
    })
    return { status: response.data?.status ?? 'unknown' }
  },

  // -------------------------------------------------------------------------
  // Auth (anonymous)
  // -------------------------------------------------------------------------
  auth: {
    async config(signal?: AbortSignal): Promise<AuthCapabilities> {
      return (await getApiClient().get<AuthCapabilities>(path('/auth/config'), { anonymous: true, signal })).data
    },

    async login(identifier: string, password: string, signal?: AbortSignal): Promise<AuthSession> {
      return (
        await getApiClient().post<AuthSession>(
          path('/auth/login'),
          { identifier, password },
          { anonymous: true, signal },
        )
      ).data
    },

    async register(
      username: string,
      email: string,
      password: string,
      signal?: AbortSignal,
    ): Promise<RegisterOutcome> {
      return (
        await getApiClient().post<RegisterOutcome>(
          path('/auth/register'),
          { username, email, password },
          { anonymous: true, signal },
        )
      ).data
    },

    async logout(signal?: AbortSignal): Promise<void> {
      await getApiClient().post(path('/auth/logout'), undefined, { signal })
    },

    async verifyEmail(token: string, signal?: AbortSignal): Promise<VerifyEmailResult> {
      return (
        await getApiClient().post<VerifyEmailResult>(
          path('/auth/verify-email'),
          { token },
          { anonymous: true, signal },
        )
      ).data
    },

    async forgotPassword(email: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().post(path('/auth/forgot-password'), { email }, { anonymous: true, signal })
    },

    async resetPassword(token: string, newPassword: string, signal?: AbortSignal): Promise<void> {
      // The migration doc names the wire field `newPassword`, while the deployed controller uses
      // `new_password`. Send both: the server binds the snake_case key, clients/tests can read the
      // camelCase one, and unknown fields are ignored by the backend.
      await getApiClient().post(
        path('/auth/reset-password'),
        { token, newPassword, new_password: newPassword },
        { anonymous: true, signal },
      )
    },

    async resendVerification(signal?: AbortSignal): Promise<void> {
      await getApiClient().post(path('/auth/resend-verification'), undefined, { signal })
    },
  },

  // -------------------------------------------------------------------------
  // User
  // -------------------------------------------------------------------------
  user: {
    async profile(signal?: AbortSignal): Promise<UserProfile> {
      return (await getApiClient().get<UserProfile>(path('/user/profile'), { signal })).data
    },

    async updateProfile(
      payload: { username?: string; email?: string },
      signal?: AbortSignal,
    ): Promise<UserProfile> {
      return (await getApiClient().put<UserProfile>(path('/user/profile'), payload, { signal })).data
    },

    async preferences(signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (await getApiClient().get<PreferencesEnvelope>(path('/user/preferences'), { signal })).data
    },

    async updatePreferences(preferences: Preferences, signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (
        await getApiClient().put<PreferencesEnvelope>(
          path('/user/preferences'),
          { preferences },
          { signal },
        )
      ).data
    },

    async changePassword(currentPassword: string, newPassword: string, signal?: AbortSignal): Promise<void> {
      // See resetPassword: both dialects are sent for the password fields.
      await getApiClient().post(path('/user/password'), {
        currentPassword,
        newPassword,
        current_password: currentPassword,
        new_password: newPassword,
      }, { signal })
    },

    async uploadAvatar(file: File, signal?: AbortSignal): Promise<AvatarUploadResult> {
      const form = new FormData()
      form.append('file', file)
      // Do not set Content-Type: fetch must supply the multipart boundary.
      return (await getApiClient().post<AvatarUploadResult>(path('/user/avatar'), form, { signal })).data
    },

    /** `avatar_url` from the profile already includes `/api/studio/user/avatar?v=...`. */
    avatarUrl(user?: UserProfile | null): string | null {
      return user?.avatar_url ?? null
    },

    async sessions(signal?: AbortSignal): Promise<SessionInfo[]> {
      return (await getApiClient().get<SessionInfo[]>(path('/user/sessions'), { signal })).data
    },

    async revokeSessions(signal?: AbortSignal): Promise<void> {
      await getApiClient().delete(path('/user/sessions'), { signal })
    },

    async deleteAccount(password: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().send('DELETE', path('/user/account'), { password }, { signal })
    },
  },

  // -------------------------------------------------------------------------
  // Layout (optimistic concurrency)
  // -------------------------------------------------------------------------
  layout: {
    async get(signal?: AbortSignal): Promise<RemoteLayout> {
      return (await getApiClient().get<RemoteLayout>(path('/layout'), { signal })).data
    },

    async put(layout: DesktopLayout, revision: number, signal?: AbortSignal): Promise<RemoteLayout> {
      return (
        await getApiClient().put<RemoteLayout>(path('/layout'), { layout, revision }, {
          headers: { 'If-Match': `layout-${revision}` },
          signal,
        })
      ).data
    },
  },

  // -------------------------------------------------------------------------
  // Admin (independent HTML entry, same API)
  // -------------------------------------------------------------------------
  admin: {
    async stats(signal?: AbortSignal): Promise<AdminStats> {
      return (await getApiClient().get<AdminStats>(path('/admin/stats'), { signal })).data
    },

    async users(signal?: AbortSignal): Promise<AdminUsersResult> {
      return (await getApiClient().get<AdminUsersResult>(path('/admin/users'), { signal })).data
    },

    async setRole(id: string, role: string, signal?: AbortSignal): Promise<SetRoleResult> {
      return (
        await getApiClient().put<SetRoleResult>(path(`/admin/users/${encodeURIComponent(id)}/role`), { role }, { signal })
      ).data
    },

    async deleteUser(id: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().delete(path(`/admin/users/${encodeURIComponent(id)}`), { signal })
    },

    async sessions(id: string, activeOnly?: boolean, signal?: AbortSignal): Promise<AdminSessionsResult> {
      const query = activeOnly === undefined ? '' : `?activeOnly=${activeOnly ? 'true' : 'false'}`
      return (
        await getApiClient().get<AdminSessionsResult>(path(`/admin/users/${encodeURIComponent(id)}/sessions${query}`), { signal })
      ).data
    },

    async revokeSessions(
      id: string,
      exceptTokenId?: string,
      signal?: AbortSignal,
    ): Promise<RevokeSessionsResult> {
      return (
        await getApiClient().send<RevokeSessionsResult>(
          'DELETE',
          path(`/admin/users/${encodeURIComponent(id)}/sessions`),
          exceptTokenId === undefined ? undefined : { except_token_id: exceptTokenId },
          { signal },
        )
      ).data
    },
  },

  // -------------------------------------------------------------------------
  // Adapt: legacy service or local static directory
  // -------------------------------------------------------------------------
  legacy: {
    async get<T>(
      legacyPath: string,
      options: { anonymous?: boolean; signal?: AbortSignal } = {},
    ): Promise<T> {
      const base = legacyBase()
      if (base === '') {
        throw new ApiError(
          '旧服务未配置（VITE_LEGACY_API_BASE 为空），该能力当前不可用。',
          503,
          'capability_unavailable',
        )
      }
      return (
        await getApiClient().get<T>(legacyPath, {
          anonymous: options.anonymous,
          signal: options.signal,
          baseOverride: base,
        })
      ).data
    },
  },
}
