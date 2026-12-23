/**
 * 唯一允许出现后端路径的模块。
 *
 * 功能代码必须调用 `meowvOSApi.*`，不得自行拼 URL。所有方法都会拆开客户端的
 * `ApiResponse` 直接返回数据，因此数据层迁移不会扩散到 store 或组件。
 */
import { getApiClient, originOfBase } from './client';
import type {
  ChatParticipant,
  ChatMessagePage,
  ChatMessageContext,
  ChatStatus,
  BingDailyWallpaperPayload,
  CameraAccess,
  CameraDevice,
  CameraDirection,
  CameraPreparation,
  CameraSession,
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
} from './types';
import type { WeatherLocationOption } from '@/domain/widget';
import type { DesktopLayout } from '@/domain/desktop';
import type { RemoteLayout } from './types';

function cameraPath(fingerprint: string) {
  if (typeof fingerprint !== 'string' || !/^[a-f0-9]{12}$/.test(fingerprint))
    throw new Error('Invalid device');
  return '/camera/devices/' + fingerprint;
}

function preparation(value: CameraPreparation) {
  if (
    !value ||
    !['ready', 'preparing', 'failed', 'stopped'].includes(value.status) ||
    typeof value.audioAvailable !== 'boolean'
  )
    throw new Error('Invalid status');
  return value;
}

export function cameraTicket(dto: CameraSession, base: string) {
  const api = new URL(base, location.origin);
  const prefix = api.pathname + '/camera/playback-sessions/';
  if (
    !['https:', 'http:'].includes(api.protocol) ||
    api.origin !== location.origin ||
    typeof dto?.playlistUrl !== 'string' ||
    typeof dto.statusUrl !== 'string'
  )
    throw new Error('Invalid media origin');
  const ticket = dto.playlistUrl.split('/').at(-2);
  if (!ticket || !/^pt_[\w-]{43}$/.test(ticket)) throw new Error('Invalid ticket');
  const path = prefix + ticket;
  for (const [url, end] of [
    [dto.playlistUrl, '/master.m3u8'],
    [dto.statusUrl, '/status'],
  ]) {
    if (url !== path + end && url !== api.origin + path + end)
      throw new Error('Invalid media path');
  }
  const relative = '/camera/playback-sessions/' + ticket;
  return {
    playlist: api.origin + path + '/master.m3u8',
    fastHlsEnabled: dto.fastHlsEnabled === true,
    initial: preparation({ status: dto.status, audioAvailable: dto.audioAvailable }),
    async status(signal: AbortSignal) {
      return preparation(
        (
          await getApiClient().get<CameraPreparation>(relative + '/status', {
            signal,
            mode: 'anonymous',
          })
        ).data,
      );
    },
    async release() {
      await getApiClient().delete(relative, { mode: 'anonymous' });
    },
  };
}

const camera = {
  async access(signal: AbortSignal) {
    const access = (
      await getApiClient().get<CameraAccess>('/camera/access', { signal, mode: 'optional' })
    ).data;
    if (
      !access ||
      typeof access.serviceAvailable !== 'boolean' ||
      typeof access.authorized !== 'boolean' ||
      !['anonymous', 'forbidden', 'authorized', 'unavailable'].includes(access.status) ||
      access.authorized !== (access.status === 'authorized')
    )
      throw new Error('Invalid camera access');
    return access;
  },
  async devices(signal: AbortSignal) {
    const devices = (await getApiClient().get<CameraDevice[]>('/camera/devices', { signal })).data;
    if (
      !Array.isArray(devices) ||
      devices.some(
        (d) =>
          !d ||
          typeof d.deviceFingerprint !== 'string' ||
          !/^[a-f0-9]{12}$/.test(d.deviceFingerprint) ||
          typeof d.displayName !== 'string' ||
          typeof d.model !== 'string' ||
          typeof d.isOnline !== 'boolean',
      )
    )
      throw new Error('Invalid devices');
    return devices;
  },
  async start(deviceFingerprint: string) {
    cameraPath(deviceFingerprint);
    const client = getApiClient();
    const dto = (
      await client.post<CameraSession>('/camera/playback-sessions', { deviceFingerprint })
    ).data;
    return cameraTicket(dto, client.base);
  },
  async move(fingerprint: string, direction: CameraDirection, signal: AbortSignal) {
    await getApiClient().post(cameraPath(fingerprint) + '/ptz', { direction }, { signal });
  },
};

const HEALTH_PATH = '/api/v1/system/health/live';

export const meowvOSApi = {
  chat: {
    hub(userId: string) {
      const url = new URL(getApiClient().base + '/chat/hub', location.origin);
      if (url.origin !== location.origin) throw new Error('Chat requires a same-origin API');
      url.searchParams.set('userId', userId);
      return url.href;
    },
    async messages(signal: AbortSignal, cursor?: { beforeId: string } | { afterId: string }) {
      const query = cursor ? '?' + new URLSearchParams(cursor) : '';
      return (await getApiClient().get<ChatMessagePage>('/chat/messages' + query, { signal })).data;
    },
    async context(id: string, signal: AbortSignal) {
      return (
        await getApiClient().get<ChatMessageContext>(
          '/chat/messages/' + encodeURIComponent(id) + '/context',
          { signal },
        )
      ).data;
    },
    async avatar(id: string, signal: AbortSignal) {
      return (
        await getApiClient().getBlob('/chat/participants/' + encodeURIComponent(id) + '/avatar', {
          signal,
        })
      ).data;
    },
    async participants(signal: AbortSignal) {
      return (await getApiClient().get<ChatParticipant[]>('/chat/participants', { signal })).data;
    },
    async status(signal: AbortSignal) {
      return (await getApiClient().get<ChatStatus>('/chat/status', { signal })).data;
    },
  },
  camera,
  // -------------------------------------------------------------------------
  // 健康检查
  // -------------------------------------------------------------------------
  async health(signal?: AbortSignal): Promise<{ status: string }> {
    const client = getApiClient();
    const response = await client.get<HealthResponse>(HEALTH_PATH, {
      mode: 'anonymous',
      signal,
      baseOverride: originOfBase(client.base),
    });
    return { status: response.data?.status ?? 'unknown' };
  },

  // -------------------------------------------------------------------------
  // 认证（匿名）
  // -------------------------------------------------------------------------
  auth: {
    async challenge(email: string, signal?: AbortSignal): Promise<EmailChallenge> {
      return (
        await getApiClient().post<EmailChallenge>(
          '/identity/email-challenges',
          { email },
          { mode: 'anonymous', signal },
        )
      ).data;
    },
    async verify(challengeId: string, code: string, signal?: AbortSignal): Promise<UserProfile> {
      return (
        await getApiClient().post<UserProfile>(
          '/identity/sessions',
          { challengeId, code },
          { mode: 'anonymous', acceptSession: true, signal },
        )
      ).data;
    },
    async logout(): Promise<void> {
      await getApiClient().delete('/identity/sessions/current');
    },
  },

  user: {
    async profile(signal?: AbortSignal): Promise<UserProfile> {
      return (await getApiClient().get<UserProfile>('/identity/users/me', { signal })).data;
    },
    async preferences(signal?: AbortSignal): Promise<PreferencesEnvelope> {
      return (
        await getApiClient().get<PreferencesEnvelope>('/os/workspace/preferences/current', {
          signal,
        })
      ).data;
    },
    async putPreferences(
      preferences: Preferences,
      revision: number,
      signal?: AbortSignal,
    ): Promise<PreferencesEnvelope> {
      return (
        await getApiClient().put<PreferencesEnvelope>(
          '/os/workspace/preferences/current',
          { preferences },
          {
            headers: { 'If-Match': `"preferences-${revision}"` },
            signal,
          },
        )
      ).data;
    },
    async uploadAvatar(file: File, signal?: AbortSignal): Promise<void> {
      const form = new FormData();
      form.append('file', file);
      await getApiClient().put('/identity/users/me/avatar', form, { signal });
    },
    async readAvatar(signal?: AbortSignal): Promise<Blob> {
      return (await getApiClient().getBlob('/identity/users/me/avatar', { signal })).data;
    },

    async removeAvatar(signal?: AbortSignal): Promise<void> {
      await getApiClient().delete('/identity/users/me/avatar', { signal });
    },

    async deletionChallenge(): Promise<EmailChallenge> {
      return (
        await getApiClient().post<EmailChallenge>('/identity/users/me/account-deletion-challenges')
      ).data;
    },
    async deleteAccount(challengeId: string, code: string): Promise<void> {
      await getApiClient().send('DELETE', '/identity/users/me', { challengeId, code });
    },
  },

  // -------------------------------------------------------------------------
  // 布局（乐观并发）
  // -------------------------------------------------------------------------
  layout: {
    async get(signal?: AbortSignal): Promise<RemoteLayout> {
      return (await getApiClient().get<RemoteLayout>('/os/workspace/layouts/current', { signal }))
        .data;
    },

    async put(
      layout: DesktopLayout,
      revision: number,
      signal?: AbortSignal,
    ): Promise<RemoteLayout> {
      return (
        await getApiClient().put<RemoteLayout>(
          '/os/workspace/layouts/current',
          { layout },
          {
            headers: { 'If-Match': `"layout-${revision}"` },
            signal,
          },
        )
      ).data;
    },
  },

  weibo: {
    async hot(signal?: AbortSignal): Promise<WeiboHotPayload> {
      return (
        await getApiClient().get<WeiboHotPayload>('/os/trending/weibo', {
          mode: 'anonymous',
          signal,
        })
      ).data;
    },
  },

  wallpaper: {
    async bingDaily(signal?: AbortSignal): Promise<BingDailyWallpaperPayload> {
      return (
        await getApiClient().get<BingDailyWallpaperPayload>('/os/wallpapers/bing', {
          mode: 'anonymous',
          signal,
        })
      ).data;
    },
  },

  weather: {
    async get(
      location: string | WeatherLocationOption,
      language: 'zh' | 'en',
      unit: 'C' | 'F',
      signal?: AbortSignal,
    ): Promise<WeatherPayload> {
      const query = new URLSearchParams({ lang: language, unit });
      if (typeof location === 'string') {
        if (location.trim()) query.set('city', location.trim());
      } else {
        query.set('latitude', String(location.latitude));
        query.set('longitude', String(location.longitude));
        query.set('name', location.name);
        if (location.countryCode) query.set('countryCode', location.countryCode);
      }
      return (
        await getApiClient().get<WeatherPayload>(`/os/weather?${query}`, {
          mode: 'anonymous',
          signal,
        })
      ).data;
    },
    async searchLocations(
      name: string,
      language: 'zh' | 'en',
      signal?: AbortSignal,
    ): Promise<{ items: WeatherLocationOption[] }> {
      const query = new URLSearchParams({ q: name.trim(), lang: language });
      return (
        await getApiClient().get<{ items: WeatherLocationOption[] }>(
          `/os/weather/locations?${query}`,
          { mode: 'anonymous', signal },
        )
      ).data;
    },
  },

  // -------------------------------------------------------------------------
  // 音乐（Meowv.Api.Music）
  // -------------------------------------------------------------------------
  music: {
    async search(
      q: string,
      cursor?: string | null,
      limit = 30,
      signal?: AbortSignal,
    ): Promise<MusicSearchPage> {
      const query = new URLSearchParams({ q: q.trim(), limit: String(limit) });
      if (cursor) query.set('cursor', cursor);
      return (
        await getApiClient().get<MusicSearchPage>(`/music/catalog/search?${query}`, {
          mode: 'optional',
          signal,
        })
      ).data;
    },

    async recommendations(signal?: AbortSignal): Promise<MusicRecommendationPage> {
      return (
        await getApiClient().get<MusicRecommendationPage>('/music/recommendations', {
          mode: 'optional',
          signal,
        })
      ).data;
    },

    async candidates(
      cursor?: string | null,
      limit = 30,
      signal?: AbortSignal,
    ): Promise<MusicRecommendationPage> {
      const query = new URLSearchParams({ limit: String(limit) });
      if (cursor) query.set('cursor', cursor);
      return (
        await getApiClient().get<MusicRecommendationPage>(
          `/music/recommendations/candidates?${query}`,
          {
            mode: 'optional',
            signal,
          },
        )
      ).data;
    },

    async radio(signal?: AbortSignal): Promise<MusicRecommendationPage> {
      return (
        await getApiClient().get<MusicRecommendationPage>('/music/recommendations/radio', {
          mode: 'optional',
          signal,
        })
      ).data;
    },

    async charts(signal?: AbortSignal): Promise<MusicDailyPage> {
      return (
        await getApiClient().get<MusicDailyPage>('/music/catalog/charts/daily', {
          mode: 'optional',
          signal,
        })
      ).data;
    },

    async lyrics(
      trackId: string,
      providerId?: string | null,
      signal?: AbortSignal,
    ): Promise<MusicLyricsDto> {
      const query = new URLSearchParams({ trackId });
      if (providerId) query.set('providerId', providerId);
      return (
        await getApiClient().get<MusicLyricsDto>(`/music/lyrics?${query}`, {
          mode: 'anonymous',
          signal,
        })
      ).data;
    },

    async resolve(input: MusicResolveRequest, signal?: AbortSignal): Promise<MusicResolvedTrack> {
      return (
        await getApiClient().post<MusicResolvedTrack>('/music/tracks/resolve', input, {
          mode: 'optional',
          signal,
        })
      ).data;
    },

    async access(signal?: AbortSignal): Promise<MusicAccess> {
      return (
        await getApiClient().get<MusicAccess>('/music/access', {
          mode: 'optional',
          signal,
        })
      ).data;
    },

    async providers(signal?: AbortSignal): Promise<MusicProviders> {
      return (
        await getApiClient().get<MusicProviders>('/music/catalog/providers', {
          mode: 'anonymous',
          signal,
        })
      ).data;
    },
  },

  catalog: {
    faviconBaseUrl(size = 64): string {
      return `${getApiClient().base}/os/catalog/favicons?size=${size}`;
    },

    async categories(signal?: AbortSignal): Promise<CategoriesResponse> {
      return (
        await getApiClient().get<CategoriesResponse>('/os/catalog/categories', {
          mode: 'anonymous',
          signal,
        })
      ).data;
    },

    async sites(categoryId: string, signal?: AbortSignal): Promise<SitesResponse> {
      return (
        await getApiClient().get<SitesResponse>(
          `/os/catalog/categories/${encodeURIComponent(categoryId)}/sites`,
          { mode: 'anonymous', signal },
        )
      ).data;
    },

    async search(query: string, limit = 50, signal?: AbortSignal): Promise<SearchResponse> {
      return (
        await getApiClient().get<SearchResponse>(
          `/os/catalog/sites/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`,
          { mode: 'anonymous', signal },
        )
      ).data;
    },
  },
};
