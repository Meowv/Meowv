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
  CameraPlaybackCapabilities,
  CameraWebRtcOffer,
  CameraWebRtcAnswer,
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

// 信令必须使用当前同源平台 API，禁止响应中的路径或任意连接 URL。
function cameraRtcClient() {
  const client = getApiClient();
  const base = new URL(client.base, location.origin);
  if (
    base.origin !== location.origin ||
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new Error('Invalid camera API origin');
  return client;
}

function validSdp(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 65536 && /^v=0\r?\n/.test(value);
}

const iceUrl =
  /^(?:stuns?|turns?):(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]{1,5})?(?:\?transport=(?:udp|tcp))?$/i;

export function cameraCapabilities(value: CameraPlaybackCapabilities): CameraPlaybackCapabilities {
  if (
    !value ||
    !['hls', 'auto', 'webrtc'].includes(value.transport) ||
    typeof value.webRtcAvailable !== 'boolean' ||
    (value.fastHlsEnabled !== undefined && typeof value.fastHlsEnabled !== 'boolean') ||
    !Array.isArray(value.iceServers) ||
    value.iceServers.length > 8 ||
    value.iceServers.some(
      (server) =>
        !server ||
        !Array.isArray(server.urls) ||
        !server.urls.length ||
        server.urls.length > 8 ||
        server.urls.some(
          (url) => typeof url !== 'string' || url.length > 300 || !iceUrl.test(url),
        ) ||
        (server.username != null &&
          (typeof server.username !== 'string' || server.username.length > 512)) ||
        (server.credential != null &&
          (typeof server.credential !== 'string' || server.credential.length > 512)),
    )
  )
    throw new Error('Invalid playback capabilities');
  return value;
}

export function cameraRtcTicket(dto: CameraWebRtcAnswer) {
  if (!dto || typeof dto.ticket !== 'string' || !/^rt_[\w-]{43}$/.test(dto.ticket))
    throw new Error('Invalid RTC ticket');
  const relative = '/camera/webrtc-sessions/' + dto.ticket;
  async function release() {
    // 仍携带同源会话；旧连接释放失败不得注销当前用户。
    await cameraRtcClient().delete(relative, { mode: 'optional' });
  }
  try {
    if (
      dto.type !== 'answer' ||
      !validSdp(dto.sdp) ||
      typeof dto.expiresAt !== 'string' ||
      !Number.isFinite(Date.parse(dto.expiresAt))
    )
      throw new Error('Invalid RTC answer');
    return {
      answer: { type: dto.type, sdp: dto.sdp } satisfies RTCSessionDescriptionInit,
      expiresAt: Date.parse(dto.expiresAt),
      initial: preparation({ status: dto.status, audioAvailable: dto.audioAvailable }),
      async heartbeat(signal: AbortSignal) {
        return preparation(
          (
            await cameraRtcClient().post<CameraPreparation>(relative + '/heartbeat', undefined, {
              signal,
            })
          ).data,
        );
      },
      release,
    };
  } catch (error) {
    // 合法票据已签发，即使答复其余字段有误也要回收。
    void release().catch(() => {});
    throw error;
  }
}

const camera = {
  async capabilities(signal: AbortSignal) {
    return cameraCapabilities(
      (
        await cameraRtcClient().get<CameraPlaybackCapabilities>('/camera/playback-capabilities', {
          signal,
          timeoutMs: 5000,
        })
      ).data,
    );
  },
  async startWebRtc(offer: CameraWebRtcOffer) {
    cameraPath(offer.deviceFingerprint);
    if (offer.type !== 'offer' || !validSdp(offer.sdp)) throw new Error('Invalid RTC offer');
    const dto = (
      await cameraRtcClient().post<CameraWebRtcAnswer>('/camera/webrtc-sessions', offer, {
        timeoutMs: 45000,
      })
    ).data;
    return cameraRtcTicket(dto);
  },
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
