/**
 * 唯一允许出现后端路径的模块。
 *
 * 功能代码必须调用 `meowvOSApi.*`，不得自行拼 URL。所有方法都会拆开客户端的
 * `ApiResponse` 直接返回数据，因此数据层迁移不会扩散到 store 或组件。
 */
import { getApiClient, originOfBase } from './client'
import type {
  BingDailyWallpaperPayload,
  MusicAccess,
  MusicDailyPage,
  MusicLyricsDto,
  MusicProviders,
  MusicRecommendationPage,
  MusicResolveRequest,
  MusicResolvedTrack,
  MusicSearchPage,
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

const HEALTH_PATH = '/api/v1/system/health/live'

export const meowvOSApi = {
  // -------------------------------------------------------------------------
  // 健康检查
  // -------------------------------------------------------------------------
  async health(signal?: AbortSignal): Promise<{ status: string }> {
    const client = getApiClient()
    const response = await client.get<HealthResponse>(HEALTH_PATH, {
      mode: 'anonymous',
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
      return (await getApiClient().post<EmailChallenge>('/identity/email-challenges', { email }, { mode: 'anonymous', signal })).data
    },
    async verify(challengeId: string, code: string, signal?: AbortSignal): Promise<UserProfile> {
      return (await getApiClient().post<UserProfile>('/identity/sessions', { challengeId, code }, { mode: 'anonymous', acceptSession: true, signal })).data
    },
    async logout(): Promise<void> {
      await getApiClient().delete('/identity/sessions/current')
    },
  },

  user: {
    async profile(signal?: AbortSignal): Promise<UserProfile> {
      return (await getApiClient().get<UserProfile>('/identity/users/me', { signal })).data
    },
    async preferences(signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (await getApiClient().get<PreferencesEnvelope>('/os/workspace/preferences/current', { signal })).data
    },
    async putPreferences(preferences: Preferences, revision: number, signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (await getApiClient().put<PreferencesEnvelope>('/os/workspace/preferences/current', { preferences }, {
        headers: { 'If-Match': `"preferences-${revision}"` }, signal,
      })).data
    },
    async uploadAvatar(file: File, signal?: AbortSignal): Promise<void> {
      const form = new FormData()
      form.append('file', file)
      await getApiClient().put('/identity/users/me/avatar', form, { signal })
    },
    async readAvatar(signal?: AbortSignal): Promise<Blob> {
      return (await getApiClient().getBlob('/identity/users/me/avatar', { signal })).data
    },

    async removeAvatar(signal?: AbortSignal): Promise<void> {
      await getApiClient().delete('/identity/users/me/avatar', { signal })
    },

    async deletionChallenge(): Promise<EmailChallenge> {
      return (await getApiClient().post<EmailChallenge>('/identity/users/me/account-deletion-challenges')).data
    },
    async deleteAccount(challengeId: string, code: string): Promise<void> {
      await getApiClient().send('DELETE', '/identity/users/me', { challengeId, code })
    },
  },

  // -------------------------------------------------------------------------
  // 布局（乐观并发）
  // -------------------------------------------------------------------------
  layout: {
    async get(signal?: AbortSignal): Promise<RemoteLayout> {
      return (await getApiClient().get<RemoteLayout>('/os/workspace/layouts/current', { signal })).data
    },

    async put(layout: DesktopLayout, revision: number, signal?: AbortSignal): Promise<RemoteLayout> {
      return (
        await getApiClient().put<RemoteLayout>('/os/workspace/layouts/current', { layout }, {
          headers: { 'If-Match': `"layout-${revision}"` },
          signal,
        })
      ).data
    },
  },

  weibo: {
    async hot(signal?: AbortSignal): Promise<WeiboHotPayload> {
      return (await getApiClient().get<WeiboHotPayload>('/os/trending/weibo', { mode: 'anonymous', signal })).data
    },
  },

  wallpaper: {
    async bingDaily(signal?: AbortSignal): Promise<BingDailyWallpaperPayload> {
      return (await getApiClient().get<BingDailyWallpaperPayload>('/os/wallpapers/bing', { mode: 'anonymous', signal })).data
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
      return (await getApiClient().get<WeatherPayload>(`/os/weather?${query}`, { mode: 'anonymous', signal })).data
    },
    async searchLocations(name: string, language: 'zh' | 'en', signal?: AbortSignal): Promise<{ items: WeatherLocationOption[] }> {
      const query = new URLSearchParams({ q: name.trim(), lang: language })
      return (await getApiClient().get<{ items: WeatherLocationOption[] }>(`/os/weather/locations?${query}`, { mode: 'anonymous', signal })).data
    },
  },

  // -------------------------------------------------------------------------
  // 音乐（Meowv.Api.Music）
  // -------------------------------------------------------------------------
  music: {
    async search(q: string, cursor?: string | null, limit = 30, signal?: AbortSignal): Promise<MusicSearchPage> {
      const query = new URLSearchParams({ q: q.trim(), limit: String(limit) })
      if (cursor) query.set('cursor', cursor)
      return (await getApiClient().get<MusicSearchPage>(`/music/catalog/search?${query}`, {
        mode: 'optional', signal,
      })).data
    },

    async recommendations(signal?: AbortSignal): Promise<MusicRecommendationPage> {
      return (await getApiClient().get<MusicRecommendationPage>('/music/recommendations', {
        mode: 'optional', signal,
      })).data
    },

    async candidates(cursor?: string | null, limit = 30, signal?: AbortSignal): Promise<MusicRecommendationPage> {
      const query = new URLSearchParams({ limit: String(limit) })
      if (cursor) query.set('cursor', cursor)
      return (await getApiClient().get<MusicRecommendationPage>(`/music/recommendations/candidates?${query}`, {
        mode: 'optional', signal,
      })).data
    },

    async radio(signal?: AbortSignal): Promise<MusicRecommendationPage> {
      return (await getApiClient().get<MusicRecommendationPage>('/music/recommendations/radio', {
        mode: 'optional', signal,
      })).data
    },

    async charts(signal?: AbortSignal): Promise<MusicDailyPage> {
      return (await getApiClient().get<MusicDailyPage>('/music/catalog/charts/daily', {
        mode: 'optional', signal,
      })).data
    },

    async lyrics(trackId: string, providerId?: string | null, signal?: AbortSignal): Promise<MusicLyricsDto> {
      const query = new URLSearchParams({ trackId })
      if (providerId) query.set('providerId', providerId)
      return (await getApiClient().get<MusicLyricsDto>(`/music/lyrics?${query}`, {
        mode: 'anonymous', signal,
      })).data
    },

    async resolve(input: MusicResolveRequest, signal?: AbortSignal): Promise<MusicResolvedTrack> {
      return (await getApiClient().post<MusicResolvedTrack>('/music/tracks/resolve', input, {
        mode: 'optional', signal,
      })).data
    },

    async access(signal?: AbortSignal): Promise<MusicAccess> {
      return (await getApiClient().get<MusicAccess>('/music/access', {
        mode: 'optional', signal,
      })).data
    },

    async providers(signal?: AbortSignal): Promise<MusicProviders> {
      return (await getApiClient().get<MusicProviders>('/music/catalog/providers', {
        mode: 'anonymous', signal,
      })).data
    },
  },

  catalog: {
    faviconBaseUrl(size = 64): string {
      return `${getApiClient().base}/os/catalog/favicons?size=${size}`
    },

    async categories(signal?: AbortSignal): Promise<CategoriesResponse> {
      return (await getApiClient().get<CategoriesResponse>('/os/catalog/categories', {
        mode: 'anonymous', signal,
      })).data
    },

    async sites(categoryId: string, signal?: AbortSignal): Promise<SitesResponse> {
      return (await getApiClient().get<SitesResponse>(
        `/os/catalog/categories/${encodeURIComponent(categoryId)}/sites`,
        { mode: 'anonymous', signal },
      )).data
    },

    async search(query: string, limit = 50, signal?: AbortSignal): Promise<SearchResponse> {
      return (await getApiClient().get<SearchResponse>(
        `/os/catalog/sites/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`,
        { mode: 'anonymous', signal },
      )).data
    },
  },

}
