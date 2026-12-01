/**
 * 唯一允许出现后端路径的模块。
 *
 * 功能代码必须调用 `studioApi.*`，不得自行拼 URL。所有方法都会拆开客户端的
 * `ApiResponse` 直接返回数据，因此数据层迁移不会扩散到 store 或组件。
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

const HEALTH_PATH = '/api/health'

export const studioApi = {
  // -------------------------------------------------------------------------
  // 健康检查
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
  // 认证（匿名）
  // -------------------------------------------------------------------------
  auth: {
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
      // 迁移文档写的是 `newPassword`，已部署的控制器使用 `new_password`。
      // 两个字段都发送：服务端绑定 snake_case，客户端/测试读取 camelCase，
      // 后端会忽略未知字段。
      await getApiClient().post(
        '/auth/reset-password',
        { token, newPassword, new_password: newPassword },
        { anonymous: true, signal },
      )
    },

    async resendVerification(email: string, signal?: AbortSignal): Promise<void> {
      await getApiClient().post('/auth/resend-verification', { email }, { anonymous: true, signal })
    },
  },

  // -------------------------------------------------------------------------
  // 用户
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
      // 与 resetPassword 相同：密码字段同时发送两种命名。
      await getApiClient().post('/user/password', {
        currentPassword,
        newPassword,
        current_password: currentPassword,
        new_password: newPassword,
      }, { signal })
    },

    async uploadAvatar(file: File, signal?: AbortSignal): Promise<AvatarUploadResult> {
      const form = new FormData()
      form.append('file', file)
      // 不设置 Content-Type：multipart 边界由 fetch 自动生成。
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

    /** 资料中的 `avatar_url` 已包含 `/api/studio/user/avatar?v=...`。 */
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
  // 布局（乐观并发）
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

    async list(feed: 'bilibili', signal?: AbortSignal): Promise<TrendingPayload> {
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
  // 后台管理（独立 HTML 入口，共用 API）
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
