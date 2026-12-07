import { NOTES_APP, EXPLORE_APP, SETTINGS_APP, WALLPAPER_APP, WIDGETS_APP } from '@/domain/systemApps'
import type { DesktopItem } from '@/domain/desktop'
import { getWidgetDefinition } from '@/features/widgets'

const apps: Record<string, { title: string; key: string }> = {
  [NOTES_APP.id]: { title: NOTES_APP.title, key: 'notes.title' },
  [SETTINGS_APP.id]: { title: SETTINGS_APP.title, key: 'desktop.settings' },
  [WALLPAPER_APP.id]: { title: WALLPAPER_APP.title, key: 'wallpaper.title' },
  [EXPLORE_APP.id]: { title: EXPLORE_APP.title, key: 'nav.explore' },
  [WIDGETS_APP.id]: { title: WIDGETS_APP.title, key: 'desktop.widgets' },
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
    ? t(definition.meta.labelKey) : item.title
}
