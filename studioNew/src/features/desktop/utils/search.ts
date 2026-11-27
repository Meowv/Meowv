import { isAllowedLinkUrl } from './urlPolicy'

export const SEARCH_MODES = ['web', 'bing', 'bookmarks', 'history', 'desktop'] as const

export type SearchMode = (typeof SEARCH_MODES)[number]

export function isSearchMode(value: unknown): value is SearchMode {
  return SEARCH_MODES.some((mode) => mode === value)
}

export function webSearchTarget(query: string, mode: 'web' | 'bing'): string | null {
  const text = query.trim()
  if (!text) return null

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return isAllowedLinkUrl(text) ? text : null

  // A domain-like value without a scheme can be opened directly. Keep ordinary words as searches.
  if (!/\s/.test(text) && /^(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]+(?::\d+)?(?:[/?#].*)?$/u.test(text)) {
    const url = `https://${text}`
    return isAllowedLinkUrl(url) ? url : null
  }

  const endpoint = mode === 'bing' ? 'https://www.bing.com/search' : 'https://www.google.com/search'
  return `${endpoint}?q=${encodeURIComponent(text)}`
}
