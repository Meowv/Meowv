import { SETTINGS_APP, SETTINGS_APP_ID, WALLPAPER_APP } from '@/domain/systemApps'
import type { DesktopItem } from '@/domain/desktop'
import { getWidgetDefinition } from '@/features/widgets'

const apps: Record<string, { title: string; key: string }> = {
  [SETTINGS_APP_ID]: { title: SETTINGS_APP.title, key: 'desktop.settings' },
  [WALLPAPER_APP.id]: { title: WALLPAPER_APP.title, key: 'wallpaper.title' },
  'app-explore': { title: 'Explore', key: 'nav.explore' },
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
  return definition && (item.title === generated || definition.meta.legacyTitles?.includes(item.title))
    ? t(definition.meta.labelKey)
    : item.title
}
