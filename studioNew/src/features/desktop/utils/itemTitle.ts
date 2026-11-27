import type { DesktopItem } from '@/types/desktop'
import { getWidgetDefinition } from '../registry/widgetRegistry'

const apps: Record<string, { title: string; key: string }> = {
  'app-bookmarks': { title: 'Bookmarks', key: 'desktop.searchMode.bookmarks' },
  'app-history': { title: 'History', key: 'desktop.searchMode.history' },
  'app-explore': { title: 'Explore', key: 'nav.explore' },
}
const originalWidgetTitles: Record<string, string> = {
  weiboHot: 'Weibo Hot',
  githubTrending: 'GitHub Trending',
}

/** Translate generated labels while keeping user-defined titles in their original text. */
export function desktopItemTitle(item: DesktopItem, t: (key: string) => string): string {
  if (item.type === 'app') {
    const app = apps[item.id]
    return app?.title === item.title ? t(app.key) : item.title
  }
  const type = item.widgetType
  if (item.type !== 'widget' || !type) return item.title
  const definition = getWidgetDefinition(type)
  const generated = type.charAt(0).toUpperCase() + type.slice(1)
  return definition && (item.title === generated || item.title === originalWidgetTitles[type])
    ? t(definition.labelKey)
    : item.title
}
