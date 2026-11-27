import type { PresetSite, SearchResult } from '@/core/api/types'

export type { PresetCategory, PresetSite, SearchResult } from '@/core/api/types'

export type ExploreSite = PresetSite | SearchResult

/** Injected from WindowHost; same signature as `useSettingsStore().t`. */
export type ExploreTranslate = (key: string, params?: Record<string, string | number>) => string

/** Result of a write, surfaced as a short-lived inline notice in the window. */
export interface AddNotice {
  kind: 'success' | 'warning' | 'error'
  message: string
}
