/** Studio 当前邮箱身份、布局同步与公开数据接口的类型。 */

import type { DesktopLayout, LayoutEnvelope } from '@/types/desktop'

export interface BackgroundUploadResult {
  reference: string
  fileSize: number
  contentType: string
  updatedAt: string
}

export interface EmailChallenge {
  challengeId: string
  expiresIn: number
  resendAfter: number
}

export interface UserProfile {
  id: string
  email: string
  avatarRevision: number
  hasCustomAvatar: boolean
}

export interface Preferences {
  [key: string]: unknown
}

export interface HealthResponse {
  status: string
}

/** `GET/PUT /api/studio/layout` 的线上信封。 */
export type RemoteLayout = LayoutEnvelope

export type SyncStrategy = 'cloudOverwriteLocal' | 'localOverwriteCloud'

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
  revision: number
  preferences: Preferences
  updated_at?: string | null
}

