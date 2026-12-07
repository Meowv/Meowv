/**
 * 唯一允许出现后端路径的模块。
 *
 * 功能代码必须调用 `studioApi.*`，不得自行拼 URL。所有方法都会拆开客户端的
 * `ApiResponse` 直接返回数据，因此数据层迁移不会扩散到 store 或组件。
 */
import { getApiClient, originOfBase } from './client'
import type {
  BingDailyWallpaperPayload,
  BackgroundUploadResult,
  EmailChallenge,
  CategoriesResponse,
  HealthResponse,
  Preferences,
  PreferencesEnvelope,
  SearchResponse,
  SitesResponse,
  WeiboHotPayload,
  UserProfile,
  WeatherPayload,
} from './types'
import type { WeatherLocationOption } from '@/domain/widget'
import type { DesktopLayout } from '@/domain/desktop'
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
    async challenge(email: string, signal?: AbortSignal): Promise<EmailChallenge> {
      return (await getApiClient().post<EmailChallenge>('/auth/email/challenges', { email }, { anonymous: true, signal })).data
    },
    async verify(challengeId: string, code: string, signal?: AbortSignal): Promise<UserProfile> {
      return (await getApiClient().post<UserProfile>('/auth/email/verify', { challengeId, code }, { anonymous: true, acceptSession: true, signal })).data
    },
    async logout(): Promise<void> {
      await getApiClient().post('/auth/logout')
    },
  },

  user: {
    async profile(signal?: AbortSignal): Promise<UserProfile> {
      return (await getApiClient().get<UserProfile>('/user/profile', { signal })).data
    },
    async preferences(signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (await getApiClient().get<PreferencesEnvelope>('/user/preferences', { signal })).data
    },
    async putPreferences(preferences: Preferences, revision: number, signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (await getApiClient().put<PreferencesEnvelope>('/user/preferences', { preferences }, {
        headers: { 'If-Match': `"preferences-${revision}"` }, signal,
      })).data
    },
    async uploadAvatar(file: File, signal?: AbortSignal): Promise<void> {
      const form = new FormData()
      form.append('file', file)
      await getApiClient().post('/user/avatar', form, { signal })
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

    async deletionChallenge(): Promise<EmailChallenge> {
      return (await getApiClient().post<EmailChallenge>('/user/account/challenges')).data
    },
    async deleteAccount(challengeId: string, code: string): Promise<void> {
      await getApiClient().send('DELETE', '/user/account', { challengeId, code })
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
        await getApiClient().put<RemoteLayout>('/layout', { layout }, {
          headers: { 'If-Match': `"layout-${revision}"` },
          signal,
        })
      ).data
    },
  },

  weibo: {
    async hot(signal?: AbortSignal): Promise<WeiboHotPayload> {
      return (await getApiClient().get<WeiboHotPayload>('/trending/weibo', { anonymous: true, signal })).data
    },
  },

  wallpaper: {
    async bingDaily(signal?: AbortSignal): Promise<BingDailyWallpaperPayload> {
      return (await getApiClient().get<BingDailyWallpaperPayload>('/bing-daily-wallpaper', { anonymous: true, signal })).data
    },
  },

  weather: {
    async get(location: string | WeatherLocationOption, language: 'zh' | 'en', unit: 'C' | 'F', signal?: AbortSignal): Promise<WeatherPayload> {
      const query = new URLSearchParams({ lang: language, unit })
      if (typeof location === 'string') {
        if (location.trim()) query.set('city', location.trim())
      } else {
        query.set('latitude', String(location.latitude))
        query.set('longitude', String(location.longitude))
        query.set('name', location.name)
        if (location.countryCode) query.set('countryCode', location.countryCode)
      }
      return (await getApiClient().get<WeatherPayload>(`/weather?${query}`, { anonymous: true, signal })).data
    },
    async searchLocations(name: string, language: 'zh' | 'en', signal?: AbortSignal): Promise<{ items: WeatherLocationOption[] }> {
      const query = new URLSearchParams({ q: name.trim(), lang: language })
      return (await getApiClient().get<{ items: WeatherLocationOption[] }>(`/weather/locations?${query}`, { anonymous: true, signal })).data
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

}
