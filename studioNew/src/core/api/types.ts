/** Studio 当前邮箱身份、布局同步与公开数据接口的类型。 */

import type { DesktopLayout } from '@/domain/desktop'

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
export interface RemoteLayout {
  layout: DesktopLayout | null
  /** 线上字段名为 snake_case，与 API 信封一致。 */
  updated_at: string | null
  /** 单调递增的修订号，用于乐观并发；0 表示尚无存储内容。 */
  revision: number
  /** 是否存在布局记录。不要从 `layout === null` 推断。 */
  exists: boolean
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
// 远程组件响应载荷
// ---------------------------------------------------------------------------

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

