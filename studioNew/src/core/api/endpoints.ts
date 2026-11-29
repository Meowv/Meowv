/**
 * The only module allowed to contain backend paths.
 *
 * Feature code must call `studioApi.*` instead of assembling URLs. All methods unwrap the
 * client's `ApiResponse` and return the payload directly, so a migration of the data layer does
 * not leak into stores or components.
 */
import { getApiClient, originOfBase } from './client'
import type {
  AdminSessionsResult,
  AdminStats,
  AdminUsersResult,
  AuthCapabilities,
  AuthSession,
  AvatarUploadResult,
  BackgroundUploadResult,
  CategoriesResponse,
  HealthResponse,
  ExternalAuthorization,
  LoginMethods,
  LoginProvider,
  Preferences,
  PreferencesEnvelope,
  RegisterOutcome,
  RevokeSessionsResult,
  SessionInfo,
  SearchResponse,
  SitesResponse,
  SetRoleResult,
  TrendingPayload,
  UserProfile,
  VerifyEmailResult,
  WeatherPayload,
} from './types'
import type { DesktopLayout } from '@/types/desktop'
import type { RemoteLayout } from './types'

export const HEALTH_PATH = '/api/health'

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
    async externalProviders(signal?: AbortSignal): Promise<LoginProvider[]> {
      const response = await getApiClient().get<{ providers: LoginProvider[] }>('/auth/external', { anonymous: true, signal })
      return Array.isArray(response.data?.providers) ? response.data.providers : []
    },

    async beginExternal(provider: LoginProvider, bind: boolean, signal?: AbortSignal): Promise<ExternalAuthorization> {
      const prefix = bind ? '/user/login-methods' : '/auth/external'
      return (await getApiClient().post<ExternalAuthorization>(`${prefix}/${encodeURIComponent(provider)}/start`, undefined, { anonymous: !bind, signal })).data
    },

    async completeExternal(state: string, proof: string, signal?: AbortSignal): Promise<AuthSession> {
      return (await getApiClient().post<AuthSession>('/auth/external/complete', { state, proof }, { anonymous: true, signal })).data
    },

    async completeExternalBinding(state: string, proof: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().post('/user/login-methods/complete', { state, proof }, { signal })
    },

    async config(signal?: AbortSignal): Promise<AuthCapabilities> {
      return (await getApiClient().get<AuthCapabilities>('/auth/config', { anonymous: true, signal })).data
    },

    async login(identifier: string, password: string, signal?: AbortSignal): Promise<AuthSession> {
      return (
        await getApiClient().post<AuthSession>(
          '/auth/login',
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
          '/auth/register',
          { username, email, password },
          { anonymous: true, signal },
        )
      ).data
    },

    async logout(signal?: AbortSignal): Promise<void> {
      await getApiClient().post('/auth/logout', undefined, { signal })
    },

    async verifyEmail(token: string, signal?: AbortSignal): Promise<VerifyEmailResult> {
      return (
        await getApiClient().post<VerifyEmailResult>(
          '/auth/verify-email',
          { token },
          { anonymous: true, signal },
        )
      ).data
    },

    async forgotPassword(email: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().post('/auth/forgot-password', { email }, { anonymous: true, signal })
    },

    async resetPassword(token: string, newPassword: string, signal?: AbortSignal): Promise<void> {
      // The migration doc names the wire field `newPassword`, while the deployed controller uses
      // `new_password`. Send both: the server binds the snake_case key, clients/tests can read the
      // camelCase one, and unknown fields are ignored by the backend.
      await getApiClient().post(
        '/auth/reset-password',
        { token, newPassword, new_password: newPassword },
        { anonymous: true, signal },
      )
    },

    async resendVerification(signal?: AbortSignal): Promise<void> {
      await getApiClient().post('/auth/resend-verification', undefined, { signal })
    },
  },

  // -------------------------------------------------------------------------
  // User
  // -------------------------------------------------------------------------
  user: {
    async profile(signal?: AbortSignal): Promise<UserProfile> {
      return (await getApiClient().get<UserProfile>('/user/profile', { signal })).data
    },

    async updateProfile(
      payload: { username?: string; email?: string },
      signal?: AbortSignal,
    ): Promise<UserProfile> {
      return (await getApiClient().put<UserProfile>('/user/profile', payload, { signal })).data
    },

    async preferences(signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (await getApiClient().get<PreferencesEnvelope>('/user/preferences', { signal })).data
    },

    async updatePreferences(preferences: Preferences, signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (await getApiClient().put<PreferencesEnvelope>('/user/preferences', { preferences }, { signal })).data
    },

    async mergePreferences(preferences: Preferences, signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (
        await getApiClient().patch<PreferencesEnvelope>(
          '/user/preferences',
          { preferences },
          { signal },
        )
      ).data
    },

    async changePassword(currentPassword: string, newPassword: string, signal?: AbortSignal): Promise<void> {
      // See resetPassword: both dialects are sent for the password fields.
      await getApiClient().post('/user/password', {
        currentPassword,
        newPassword,
        current_password: currentPassword,
        new_password: newPassword,
      }, { signal })
    },

    async loginMethods(signal?: AbortSignal): Promise<LoginMethods> {
      return (await getApiClient().get<LoginMethods>('/user/login-methods', { signal })).data
    },

    async unlinkLoginMethod(provider: LoginProvider, signal?: AbortSignal): Promise<void> {
      await getApiClient().delete(`/user/login-methods/${encodeURIComponent(provider)}`, { signal })
    },

    async uploadAvatar(file: File, signal?: AbortSignal): Promise<AvatarUploadResult> {
      const form = new FormData()
      form.append('file', file)
      // Do not set Content-Type: fetch must supply the multipart boundary.
      return (await getApiClient().post<AvatarUploadResult>('/user/avatar', form, { signal })).data
    },

    async readAvatar(signal?: AbortSignal): Promise<Blob> {
      return (await getApiClient().getBlob('/user/avatar', { signal })).data
    },

    async removeAvatar(signal?: AbortSignal): Promise<void> {
      await getApiClient().delete('/user/avatar', { signal })
    },

    async uploadBackground(image: Blob, signal?: AbortSignal): Promise<BackgroundUploadResult> {
      const form = new FormData()
      form.append('file', image, 'wallpaper')
      return (await getApiClient().post<BackgroundUploadResult>('/user/background', form, { signal })).data
    },

    async background(revision: string, signal?: AbortSignal): Promise<Blob> {
      return (await getApiClient().getBlob(`/user/background?revision=${encodeURIComponent(revision)}`, { signal })).data
    },

    async deleteBackground(revision: string, signal?: AbortSignal): Promise<void> {
      const query = new URLSearchParams({ revision })
      await getApiClient().delete(`/user/background?${query}`, { signal })
    },

    /** `avatar_url` from the profile already includes `/api/studio/user/avatar?v=...`. */
    avatarUrl(user?: UserProfile | null): string | null {
      return user?.avatar_url ?? null
    },

    async sessions(signal?: AbortSignal): Promise<SessionInfo[]> {
      return (await getApiClient().get<SessionInfo[]>('/user/sessions', { signal })).data
    },

    async revokeSessions(signal?: AbortSignal): Promise<void> {
      await getApiClient().delete('/user/sessions', { signal })
    },

    async deleteAccount(password: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().send('DELETE', '/user/account', { password }, { signal })
    },
  },

  // -------------------------------------------------------------------------
  // Layout (optimistic concurrency)
  // -------------------------------------------------------------------------
  layout: {
    async get(signal?: AbortSignal): Promise<RemoteLayout> {
      return (await getApiClient().get<RemoteLayout>('/layout', { signal })).data
    },

    async put(layout: DesktopLayout, revision: number, signal?: AbortSignal): Promise<RemoteLayout> {
      return (
        await getApiClient().put<RemoteLayout>('/layout', { layout, revision }, {
          headers: { 'If-Match': `"layout-${revision}"` },
          signal,
        })
      ).data
    },
  },

  trending: {
    async github(filters: { language?: string; since?: string }, signal?: AbortSignal): Promise<TrendingPayload> {
      const query = new URLSearchParams()
      if (filters.language) query.set('language', filters.language)
      if (filters.since) query.set('since', filters.since)
      return (await getApiClient().get<TrendingPayload>(`/trending/github${query.size ? `?${query}` : ''}`, {
        anonymous: true, signal,
      })).data
    },

    async weibo(signal?: AbortSignal): Promise<TrendingPayload> {
      return (await getApiClient().get<TrendingPayload>('/trending/weibo', { anonymous: true, signal })).data
    },

    async list(feed: 'bilibili' | 'bbc', signal?: AbortSignal): Promise<TrendingPayload> {
      return (await getApiClient().get<TrendingPayload>(`/trending/${feed}`, { anonymous: true, signal })).data
    },
  },

  weather: {
    async get(city: string, language: 'zh' | 'en', unit: 'C' | 'F', signal?: AbortSignal): Promise<WeatherPayload> {
      const query = new URLSearchParams({ lang: language, unit })
      if (city.trim()) query.set('city', city.trim())
      return (await getApiClient().get<WeatherPayload>(`/weather?${query}`, { anonymous: true, signal })).data
    },
  },

  catalog: {
    faviconBaseUrl(size = 64): string {
      return `${getApiClient().base}/favicon?size=${size}`
    },

    async categories(signal?: AbortSignal): Promise<CategoriesResponse> {
      return (await getApiClient().get<CategoriesResponse>('/preset-categories', {
        anonymous: true, signal,
      })).data
    },

    async sites(categoryId: string, signal?: AbortSignal): Promise<SitesResponse> {
      return (await getApiClient().get<SitesResponse>(
        `/preset-categories/${encodeURIComponent(categoryId)}/sites`,
        { anonymous: true, signal },
      )).data
    },

    async search(query: string, limit = 50, signal?: AbortSignal): Promise<SearchResponse> {
      return (await getApiClient().get<SearchResponse>(
        `/preset-sites/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`,
        { anonymous: true, signal },
      )).data
    },
  },

  // -------------------------------------------------------------------------
  // Admin (independent HTML entry, same API)
  // -------------------------------------------------------------------------
  admin: {
    async stats(signal?: AbortSignal): Promise<AdminStats> {
      return (await getApiClient().get<AdminStats>('/admin/stats', { signal })).data
    },

    async users(signal?: AbortSignal): Promise<AdminUsersResult> {
      return (await getApiClient().get<AdminUsersResult>('/admin/users', { signal })).data
    },

    async setRole(id: string, role: string, signal?: AbortSignal): Promise<SetRoleResult> {
      return (
        await getApiClient().put<SetRoleResult>(`/admin/users/${encodeURIComponent(id)}/role`, { role }, { signal })
      ).data
    },

    async deleteUser(id: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().delete(`/admin/users/${encodeURIComponent(id)}`, { signal })
    },

    async sessions(id: string, activeOnly?: boolean, signal?: AbortSignal): Promise<AdminSessionsResult> {
      const query = activeOnly === undefined ? '' : `?activeOnly=${activeOnly ? 'true' : 'false'}`
      return (
        await getApiClient().get<AdminSessionsResult>(`/admin/users/${encodeURIComponent(id)}/sessions${query}`, { signal })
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
          `/admin/users/${encodeURIComponent(id)}/sessions`,
          exceptTokenId === undefined ? undefined : { except_token_id: exceptTokenId },
          { signal },
        )
      ).data
    },
  },

}
