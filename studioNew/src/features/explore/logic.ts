/**
 * Pure helpers for the Explore window. No Vue, no Pinia, no network: everything here can be unit
 * tested without mounting a component or installing an API client.
 */

import type { DesktopItem } from '@/types/desktop'
import type { ExploreSite, PresetCategory, PresetSite } from './types'

/** The window renders a small first slice and grows it on scroll / button press. */
export const INITIAL_RENDER_COUNT = 20
export const RENDER_INCREMENT = 20
export const SEARCH_LIMIT = 50
export const SEARCH_DEBOUNCE_MS = 300
export const SCROLL_LOAD_THRESHOLD_PX = 200

/** Sorts by `sort_order` without mutating the response array. */
export function sortBySortOrder<T extends { sort_order: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.sort_order - b.sort_order)
}

/**
 * Normalises a URL for duplicate detection, matching the original ExploreWorld helper.
 * `https://www.a.com/x/` and `a.com/x` collapse to the same key.
 */
export function normalizeUrlForCompare(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`)
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase()
    const path = parsed.pathname.replace(/\/+$/, '') || ''
    return `${host}${path}${parsed.search}`
  } catch {
    return url.trim().toLowerCase()
  }
}

/**
 * Collects normalised URLs from a desktop layout tree (pages, folders and dock are all passed in
 * as a flat list by the caller via `store.flatItems`).
 */
export function collectExistingUrls(
  items: readonly (Pick<DesktopItem, 'url' | 'children'>)[],
): Set<string> {
  const urls = new Set<string>()
  const walk = (list: readonly (Pick<DesktopItem, 'url' | 'children'>)[]): void => {
    for (const item of list) {
      if (item.url) urls.add(normalizeUrlForCompare(item.url))
      if (item.children) walk(item.children)
    }
  }
  walk(items)
  return urls
}

/**
 * Splits preset sites into "safe to add" and "already present". Deduplication is applied both
 * against the desktop and within the batch itself (last one wins is avoided: the first wins).
 */
export function partitionSites<T extends { id: string; url: string }>(
  sites: readonly T[],
  existingUrls: ReadonlySet<string>,
): { fresh: T[]; duplicates: T[] } {
  const seen = new Set(existingUrls)
  const fresh: T[] = []
  const duplicates: T[] = []
  for (const site of sites) {
    const key = normalizeUrlForCompare(site.url)
    if (seen.has(key)) {
      duplicates.push(site)
      continue
    }
    seen.add(key)
    fresh.push(site)
  }
  return { fresh, duplicates }
}

/** Caps the next render slice at the total number of rows. */
export function nextVisibleCount(current: number, total: number, increment = RENDER_INCREMENT): number {
  if (total <= 0) return 0
  return Math.min(Math.max(current, 0) + Math.max(increment, 0), total)
}

/** First `count` rows, never more than the source length. */
export function visibleSlice<T>(items: readonly T[], count: number): T[] {
  return items.slice(0, Math.max(0, count))
}

/** True when the scroll container is within `threshold` pixels of the bottom. */
export function shouldLoadMore(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  threshold = SCROLL_LOAD_THRESHOLD_PX,
): boolean {
  if (clientHeight <= 0 || scrollHeight <= clientHeight) return false
  return scrollHeight - scrollTop - clientHeight < threshold
}

/** Translation key used for a category name; falls back to the backend name when untranslated. */
export function categoryLabelKey(name: string): string {
  return `explore.cat_${name.trim().toLowerCase()}`
}

/** Fully composed search path — `ApiClient.get` has no `params` option, so encode here. */
export function buildSearchPath(query: string, limit = SEARCH_LIMIT): string {
  return `/preset-sites/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`
}

/** True for the errors produced by an intentional request cancellation. */
export function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name = (error as { name?: unknown }).name
  return name === 'AbortError' || name === 'CanceledError'
}

/** Converts a preset row into a desktop link item. `id` is supplied by the caller for uniqueness. */
export function makeSiteItem(site: ExploreSite, id: string): DesktopItem {
  return {
    id,
    type: 'link',
    title: site.title,
    url: site.url,
    ...(site.icon ? { icon: site.icon } : {}),
  }
}

export interface MakeCategoryFolderOptions {
  category: PresetCategory
  sites: readonly PresetSite[]
  existingUrls: ReadonlySet<string>
  /** Already translated display name for the folder title. */
  displayName: string
  folderId: string
  childId: (site: PresetSite, index: number) => string
}

/**
 * Builds one folder containing every non-duplicate site of a category. Sites already on the
 * desktop are skipped rather than creating a second copy; `skipped` is reported to the caller.
 */
export function makeCategoryFolder(options: MakeCategoryFolderOptions): {
  folder: DesktopItem
  skipped: number
} {
  const { category, sites, existingUrls, displayName, folderId, childId } = options
  const { fresh, duplicates } = partitionSites(sites, existingUrls)
  return {
    folder: {
      id: folderId,
      type: 'folder',
      title: `${category.icon} ${displayName}`.trim(),
      children: fresh.map((site, index) => makeSiteItem(site, childId(site, index))),
    },
    skipped: duplicates.length,
  }
}

/** Guards against silently overflowing the layout limits enforced by the API. */
export function exceedsItemLimit(currentCount: number, incomingCount: number, maxItems: number): boolean {
  return currentCount + Math.max(0, incomingCount) > maxItems
}
