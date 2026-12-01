import type { DesktopItem } from '@/types/desktop'
import { getWidgetDefinition } from '../registry/widgetRegistry'

const apps: Record<string, { title: string; key: string }> = {
  'app-explore': { title: 'Explore', key: 'nav.explore' },
}
const originalWidgetTitles: Record<string, string> = {
  weiboHot: 'Weibo Hot',
  githubTrending: 'GitHub Trending',
}

/** 翻译生成的标题，用户自定义标题保持原文。 */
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
