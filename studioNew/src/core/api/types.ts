/**
 * Wire contracts for the Studio API.
 *
 * Field names mirror the backend JSON policy: camelCase for data fields, snake_case for envelope
 * metadata (`updated_at`, `avatar_url`, `email_verified`, `request_id`, ...).
 */

import type { DesktopLayout, LayoutEnvelope } from '@/types/desktop'

// Desktop contracts are owned by `types/desktop.ts`; re-exported here so feature code has a
// single import surface for both API payloads and local layout shapes.
export type {
  DesktopItem,
  DesktopItemType,
  DesktopLayout,
  LayoutEnvelope,
  WidgetConfig,
  WidgetSize,
  WidgetType,
} from '@/types/desktop'

export { DESKTOP_LIMITS, WIDGET_SIZES, WIDGET_TYPES, WIDGET_SIZE_MAP } from '@/types/desktop'

export interface AuthCapabilities {
  registration_enabled: boolean
  email_verification_required: boolean
  mail_configured: boolean
  password_min_length: number
  username_min_length: number
  username_max_length: number
  user_count: number
}

export interface UserProfile {
  id: string
  username: string
  email: string
  role: 'user' | 'pro' | 'admin'
  email_verified: boolean
  avatar_url: string | null
  created_at: string
  revision: number
}

export interface AuthSession {
  token: string
  expires_at: string
  user: UserProfile
}

export interface RegisterOutcome {
  requires_verification: boolean
  token: string | null
  expires_at: string | null
  user: UserProfile | null
  message: string
}

export interface SessionInfo {
  id: string
  created_at: string
  expires_at: string
  is_current: boolean
  user_agent: string | null
}

export interface Preferences {
  [key: string]: unknown
}

export interface HealthResponse {
  status: string
  version?: string
  server_time?: string
}

export interface AdminStats {
  user_count: number
  admin_count: number
  verified_count: number
  active_session_count: number
  session_count: number
  layout_count: number
  preference_count: number
  database_bytes: number
  database_note: string
}

export interface AdminUser {
  id: string
  username: string
  email: string
  role: 'user' | 'pro' | 'admin'
  email_verified: boolean
  created_at: string
  revision: number
  session_count: number
}

export interface AdminSession {
  id: string
  token_id: string
  created_at: string
  expires_at: string
  revoked_at: string | null
  user_agent: string | null
  active: boolean
}

/** Wire envelope of `GET/PUT /api/studio/layout`. */
export type RemoteLayout = LayoutEnvelope

export type SyncStrategy = 'merge' | 'cloudOverwriteLocal' | 'localOverwriteCloud'

export interface SyncConflict {
  local: DesktopLayout
  remote: RemoteLayout
  localCount: number
  remoteCount: number
}

// ---------------------------------------------------------------------------
// Public Studio preset-site catalog
// ---------------------------------------------------------------------------

export interface PresetCategory {
  id: string
  name: string
  icon: string
  sort_order: number
  site_count: number
}

export interface PresetSite {
  id: string
  title: string
  url: string
  icon: string
  description: string
  sort_order: number
}

export interface SearchResult extends PresetSite {
  category_id: string
  category_name: string
  category_icon: string
}

export interface CategoriesResponse {
  categories: PresetCategory[]
}

export interface SitesResponse {
  sites: PresetSite[]
}

export interface SearchResponse {
  results: SearchResult[]
}

// ---------------------------------------------------------------------------
// Gate: remote widget payloads (kept for the provider adapter layer)
// ---------------------------------------------------------------------------

export type RemoteState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'empty' }
  | { status: 'error'; message: string }

export type DataSource = 'live' | 'fixture'

export type TrendingKind =
  | 'githubTrending'
  | 'bilibiliHot'
  | 'xiaohongshuHot'
  | 'weiboHot'
  | 'bbcNews'

export interface TrendingItem {
  title: string
  url?: string
  description?: string
  language?: string
  stars?: number
  gainedStars?: number
  rank?: number
  heat?: number
  tag?: string
  score?: string
  creator?: string
  views?: number
  danmaku?: number
  durationSeconds?: number
  coverUrl?: string
}

export interface TrendingPayload {
  items: TrendingItem[]
  updatedAt: number
  stale?: boolean
  period?: 'daily' | 'weekly' | 'monthly'
  feedImageUrl?: string
}

export interface WeatherPayload {
  city: string
  temperature: number
  unit: 'C' | 'F'
  condition: string
  icon: string
  humidity?: number
  windSpeed?: number
  feelsLike?: number
  low?: number
  high?: number
  updatedAt: number
  stale: boolean
}

export interface StockQuote {
  symbol: string
  name: string
  price: number
  change: number
  changePercent: number
  market: 'US' | 'HK' | 'CN'
}

export interface StockPayload {
  quotes: StockQuote[]
  updatedAt: number
}

export interface ExchangeRateQuote {
  from: string
  to: string
  rate: number
  changePercent?: number
}

export interface ExchangeRatePayload {
  quotes: ExchangeRateQuote[]
  updatedAt: number
}

// ---------------------------------------------------------------------------
// Small response envelopes used by the endpoint signatures
// ---------------------------------------------------------------------------

export interface PreferencesEnvelope {
  preferences: Preferences
  updated_at?: string | null
}

export interface VerifyEmailResult {
  message: string
  user: UserProfile
}

export interface AvatarUploadResult {
  avatar_url: string
  message?: string
}

export interface SetRoleResult {
  id: string
  role: string
  revision: number
}

export interface RevokeSessionsResult {
  revoked: number
}

export interface AdminUsersResult {
  users: AdminUser[]
}

export interface AdminSessionsResult {
  sessions: AdminSession[]
}
