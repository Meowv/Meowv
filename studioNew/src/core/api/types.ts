/**
 * Studio API 的线上契约。
 *
 * 字段名遵循后端 JSON 约定：数据字段 camelCase，信封元数据 snake_case
 * （`updated_at`、`avatar_url`、`email_verified`、`request_id` 等）。
 */

import type { DesktopLayout, LayoutEnvelope } from '@/types/desktop'

export interface BackgroundUploadResult {
  reference: string
  fileSize: number
  contentType: string
  updatedAt: string
}

// 桌面数据契约由 `types/desktop.ts` 定义；在此重新导出，
// 让功能代码从同一处导入 API 数据与本地布局类型。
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
}

export type StudioRole = 'user' | 'admin'

export interface UserProfile {
  id: string
  username: string
  email: string
  role: StudioRole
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
  role: StudioRole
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

/** `GET/PUT /api/studio/layout` 的线上信封。 */
export type RemoteLayout = LayoutEnvelope

export type SyncStrategy = 'merge' | 'cloudOverwriteLocal' | 'localOverwriteCloud'

export interface SyncConflict {
  local: DesktopLayout
  remote: RemoteLayout
  localCount: number
  remoteCount: number
}

// ---------------------------------------------------------------------------
// Studio 公开预设站点目录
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
// 远程组件数据开关（供 provider 适配层保留）
// ---------------------------------------------------------------------------

export type TrendingKind =
  | 'githubTrending'
  | 'bilibiliHot'
  | 'weiboHot'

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

// ---------------------------------------------------------------------------
// 端点签名使用的小型响应信封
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
  role: StudioRole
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
