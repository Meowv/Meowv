/** MeowvOS 当前邮箱身份、布局同步与公开数据接口的类型。 */

import type { DesktopLayout } from '@/domain/desktop';

export interface EmailChallenge {
  challengeId: string;
  expiresIn: number;
  resendAfter: number;
}

export interface UserProfile {
  id: string;
  email: string;
  avatarRevision: number;
  hasCustomAvatar: boolean;
}

export interface Preferences {
  [key: string]: unknown;
}

export interface HealthResponse {
  status: string;
}

/** `GET/PUT /api/v1/os/workspace/layouts/current` 的线上信封。 */
export interface RemoteLayout {
  layout: DesktopLayout | null;
  /** 线上字段名为 snake_case，与 API 信封一致。 */
  updated_at: string | null;
  /** 单调递增的修订号，用于乐观并发；0 表示尚无存储内容。 */
  revision: number;
  /** 是否存在布局记录。不要从 `layout === null` 推断。 */
  exists: boolean;
}

// ---------------------------------------------------------------------------
// MeowvOS 公开预设站点目录
// ---------------------------------------------------------------------------

export interface PresetCategory {
  id: string;
  name: string;
  icon: string;
  sort_order: number;
  site_count: number;
}

export interface PresetSite {
  id: string;
  title: string;
  url: string;
  icon: string;
  description: string;
  sort_order: number;
}

export interface SearchResult extends PresetSite {
  category_id: string;
  category_name: string;
  category_icon: string;
}

export interface CategoriesResponse {
  categories: PresetCategory[];
}

export interface SitesResponse {
  sites: PresetSite[];
}

export interface SearchResponse {
  results: SearchResult[];
}

// ---------------------------------------------------------------------------
// 远程组件响应载荷
// ---------------------------------------------------------------------------

export interface WeiboHotItem {
  title: string;
  url?: string;
  rank?: number;
  heat?: number;
  tag?: string;
}

export interface WeiboHotPayload {
  items: WeiboHotItem[];
  updatedAt: number;
  stale?: boolean;
}

/** `GET /api/v1/os/wallpapers/bing` 的响应。 */
export interface BingDailyWallpaperPayload {
  url: string;
  /** `yyyy-MM-dd`，与 Bing 展示日期一致。 */
  date: string;
  fetchedAt: number;
}

export interface WeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
  countryCode?: string;
  timezone: string;
  utcOffsetSeconds: number;
  source: 'manual' | 'ip' | 'fallback';
}

export interface WeatherHourly {
  time: number;
  temperature?: number | null;
  weatherCode?: number | null;
  isDay?: boolean;
  precipitationProbability?: number | null;
  precipitation?: number | null;
  uvIndex?: number | null;
  windSpeed?: number | null;
  windDirection?: number | null;
  windGusts?: number | null;
  humidity?: number | null;
  feelsLike?: number | null;
}

export interface WeatherDaily {
  date: string;
  weatherCode?: number | null;
  low?: number | null;
  high?: number | null;
  precipitationProbability?: number | null;
  precipitation?: number | null;
  sunrise?: number;
  sunset?: number;
  uvIndexMax?: number | null;
  windSpeedMax?: number | null;
  windGustsMax?: number | null;
  moonrise?: number | null;
  moonset?: number | null;
  moonPhase?: number | null;
}

export interface WeatherAirQuality {
  aqi: number;
  standard: 'US' | 'EU';
  pm25?: number;
  pm10?: number;
  updatedAt: number;
  stale: boolean;
}

export interface WeatherPayload {
  schemaVersion?: 2;
  city: string;
  temperature: number;
  unit: 'C' | 'F';
  condition: string;
  icon: string;
  weatherCode?: number;
  isDay?: boolean;
  humidity?: number;
  windSpeed?: number;
  windSpeedUnit?: 'm/s';
  windDirection?: number;
  precipitation?: number;
  feelsLike?: number;
  low?: number;
  high?: number;
  windGusts?: number | null;
  surfacePressure?: number | null;
  seaLevelPressure?: number | null;
  visibility?: number | null;
  dewPoint?: number | null;
  cloudCover?: number | null;
  location?: WeatherLocation;
  hourly?: WeatherHourly[];
  daily?: WeatherDaily[];
  airQuality?: WeatherAirQuality;
  fetchedAt?: number;
  updatedAt: number;
  stale: boolean;
}

// ---------------------------------------------------------------------------
// 端点签名使用的小型响应信封
// ---------------------------------------------------------------------------

export interface PreferencesEnvelope {
  revision: number;
  preferences: Preferences;
  updated_at?: string | null;
}

// ---------------------------------------------------------------------------
// 音乐（Meowv.Api.Music）
// ---------------------------------------------------------------------------

export interface MusicSourceDto {
  providerId: string;
  sourceTrackId: string;
  confidence?: number | null;
  edition?: string | null;
}

export interface MusicTrackDto {
  id: string;
  title: string;
  artists: string[];
  album: string | null;
  durationMs: number | null;
  coverUrl: string | null;
  isrc: string | null;
  availability: string;
  sources: MusicSourceDto[];
}

export interface MusicSearchPage {
  items: MusicTrackDto[];
  nextCursor: string | null;
  partial: boolean;
  warnings: string[];
}

export interface MusicRecommendationPage {
  items: MusicTrackDto[];
  nextCursor: string | null;
  strategy: string;
  generatedAt: string;
  partial: boolean;
  warnings: string[] | null;
  discoveryTrackIds?: string[] | null;
}

export interface MusicDailyRank {
  source: string;
  rank: number;
}

export interface MusicDailyItem {
  track: MusicTrackDto;
  ranks: MusicDailyRank[];
}

export interface MusicDailySource {
  source: string;
  capturedAt: string;
  sourceUpdatedAt: string;
  stale: boolean;
}

export interface MusicDailyPage {
  chart: string;
  period: string;
  sources: MusicDailySource[];
  items: MusicDailyItem[];
  partial: boolean;
  warnings: string[];
}

export interface MusicLyricsDto {
  trackId: string;
  providerId: string | null;
  lrc: string | null;
}

export interface MusicAudioDto {
  url: string;
  mimeType: string | null;
  durationMs: number | null;
  expiresAt: string | null;
  seekable: boolean;
}

export interface MusicResolvedTrack {
  trackId: string;
  providerId: string;
  sourceTrackId: string;
  confidence: number;
  audio: MusicAudioDto;
}

export interface MusicAccess {
  membershipGranted: boolean;
  membershipAvailable: boolean;
}

export interface MusicProviderDto {
  id: string;
  displayName: string;
  status: string;
  capabilities: string[];
  supportsFullTrack: boolean;
}

export interface MusicProviders {
  providers: MusicProviderDto[];
}

export interface MusicResolveRequest {
  trackId: string;
  preferredProviderId?: string;
  quality?: string;
  excludedProviderId?: string;
}

export interface CameraDevice {
  deviceFingerprint: string;
  displayName: string;
  model: string;
  isOnline: boolean;
}
export type CameraDirection = 'left' | 'right' | 'up' | 'down';
export interface CameraPreparation {
  status: 'ready' | 'preparing' | 'failed' | 'stopped';
  audioAvailable: boolean;
}
export interface CameraSession extends CameraPreparation {
  playlistUrl: string;
  statusUrl: string;
}
export type CameraTransport = 'hls' | 'auto' | 'webrtc';
export interface CameraIceServer {
  urls: string[];
  username?: string | null;
  credential?: string | null;
}
export interface CameraPlaybackCapabilities {
  transport: CameraTransport;
  webRtcAvailable: boolean;
  fastHlsEnabled?: boolean;
  iceServers: CameraIceServer[];
}
export interface CameraWebRtcOffer {
  deviceFingerprint: string;
  type: 'offer';
  sdp: string;
}
export interface CameraWebRtcAnswer extends CameraPreparation {
  type: 'answer';
  sdp: string;
  ticket: string;
  expiresAt: string;
}
export interface CameraAccess {
  status: 'anonymous' | 'forbidden' | 'authorized' | 'unavailable';
  authorized: boolean;
  serviceAvailable: boolean;
}

export interface ChatParticipant {
  id: string;
  nickname: string;
  avatarRevision: number;
}
export interface ChatMentionRequest {
  userId: string;
  start: number;
  length: number;
}
export interface ChatMention extends ChatMentionRequest {
  nickname: string;
}
export interface ChatReply {
  id: string;
  nickname: string;
  content: string;
  deleted: boolean;
  unavailable: boolean;
  revision: number;
}
export interface ChatMessageContext {
  items: ChatMessage[];
  hasMoreBefore: boolean;
  hasMoreAfter: boolean;
}
export interface ChatMessage {
  id: string;
  clientMessageId: string;
  userId: string;
  nickname: string;
  avatarRevision: number;
  content: string;
  createdAt: string;
  deleted: boolean;
  revision: number;
  reply: ChatReply | null;
  mentions: ChatMention[];
}
export interface ChatMessagePage {
  items: ChatMessage[];
  hasMore: boolean;
  nextCursor: string | null;
}
export interface ChatAck {
  reply: ChatReply | null;
  mentions: ChatMention[];
  id: string;
  clientMessageId: string;
  createdAt: string;
}
export interface ChatStatus {
  onlineUsers: number;
  serverTime: string;
  messageCleanupEnabled: boolean;
  retentionDays: number;
  maxMessageChars: number;
  maxMessageBytes: number;
}

export interface ChatDeleted {
  id: string;
  permanent: boolean;
  revision: number;
}
