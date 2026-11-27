/**
 * Wire contracts for the public preset-site endpoints and the Explore window body.
 *
 * The three endpoints need no authentication: they return seed data that is already public. The
 * shapes mirror `原项目 ExploreWorld.tsx` field for field.
 */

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

/** A search hit also carries the category it belongs to. */
export interface SearchResult extends PresetSite {
  category_id: string
  category_name: string
  category_icon: string
}

export type ExploreSite = PresetSite | SearchResult

export interface CategoriesResponse {
  categories: PresetCategory[]
}

export interface SitesResponse {
  sites: PresetSite[]
}

export interface SearchResponse {
  results: SearchResult[]
}

/** Injected from WindowHost; same signature as `useSettingsStore().t`. */
export type ExploreTranslate = (key: string, params?: Record<string, string | number>) => string

/** Result of a write, surfaced as a short-lived inline notice in the window. */
export interface AddNotice {
  kind: 'success' | 'warning' | 'error'
  message: string
}
