import type { PresetSite, SearchResult } from '@/core/api/types'

export type { PresetCategory, PresetSite, SearchResult } from '@/core/api/types'

export type ExploreSite = PresetSite | SearchResult

/** 由 WindowHost 注入；签名与 `useSettingsStore().t` 相同。 */
export type ExploreTranslate = (key: string, params?: Record<string, string | number>) => string

/** 写入结果，以短暂的内联提示展示在窗口中。 */
export interface AddNotice {
  kind: 'success' | 'warning' | 'error'
  message: string
}
