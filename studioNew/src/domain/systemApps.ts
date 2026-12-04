import type { DesktopItem, DesktopLayout } from './desktop'

export const WALLPAPER_APP: DesktopItem = { id: 'app-wallpaper', type: 'app', title: 'Wallpaper', icon: 'wallpapers' }

export const SETTINGS_APP_ID = 'app-settings'

export const SETTINGS_APP: DesktopItem = {
  id: SETTINGS_APP_ID,
  type: 'app',
  title: 'Settings',
  icon: 'gear',
}

export function isSettingsApp(item: { id?: unknown; type?: unknown }): boolean {
  return item.id === SETTINGS_APP_ID && item.type === 'app'
}

/** Put Settings back when an older layout or a removed folder did not contain it. */
export function withSettingsApp(layout: DesktopLayout): DesktopLayout {
  let found = false
  function visit(items: DesktopItem[]): DesktopItem[] {
    let changed = false
    const next = items.flatMap(item => {
      if (item.id === SETTINGS_APP_ID) {
        if (found) {
          changed = true
          return []
        }
        found = true
        if (isSettingsApp(item) && item.title === SETTINGS_APP.title && item.icon === SETTINGS_APP.icon && !item.url && !item.children) return [item]
        changed = true
        return [{ ...SETTINGS_APP }]
      }
      const children = item.children && visit(item.children)
      if (children === item.children) return [item]
      changed = true
      return [{ ...item, children }]
    })
    return changed ? next : items
  }
  const pages = layout.pages.map(visit)
  if (!found) {
    const [first = [], ...rest] = pages
    return { pages: [[...first, { ...SETTINGS_APP }], ...rest] }
  }
  return pages.every((page, index) => page === layout.pages[index]) ? layout : { pages }
}
