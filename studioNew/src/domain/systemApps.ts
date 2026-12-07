import { isDesktopPosition, type DesktopItem, type DesktopLayout } from './desktop'

export const SETTINGS_APP_ID = 'app-settings'
export const WIDGETS_APP_ID = 'app-widgets'

export const SETTINGS_APP: DesktopItem = { id: SETTINGS_APP_ID, type: 'app', title: 'Settings', icon: 'settings' }
export const EXPLORE_APP: DesktopItem = { id: 'app-explore', type: 'app', title: 'Explore', icon: 'explore' }
export const WALLPAPER_APP: DesktopItem = { id: 'app-wallpaper', type: 'app', title: 'Wallpaper', icon: 'wallpapers' }
export const WIDGETS_APP: DesktopItem = { id: WIDGETS_APP_ID, type: 'app', title: '小组件', icon: 'widgets' }

export const NOTES_APP: DesktopItem = { id: 'app-notes', type: 'app', title: 'Stickies', icon: 'notes' }

export const SYSTEM_APPS = [SETTINGS_APP, EXPLORE_APP, WALLPAPER_APP, WIDGETS_APP, NOTES_APP] as const
const appsById = new Map(SYSTEM_APPS.map(app => [app.id, app]))

export function isSystemAppId(id: unknown): boolean {
  return typeof id === 'string' && appsById.has(id)
}

export function isSystemApp(item: { id?: unknown; type?: unknown }): boolean {
  return item.type === 'app' && isSystemAppId(item.id)
}

/** 补齐旧布局的入口，保留桌面上原有的页码和网格坐标。 */
export function withSystemApps(layout: DesktopLayout): DesktopLayout {
  const found = new Set<string>()
  function visit(items: DesktopItem[], topLevel: boolean): DesktopItem[] {
    let changed = false
    const next = items.flatMap(item => {
      const app = appsById.get(item.id)
      if (app) {
        if (!topLevel || found.has(item.id)) {
          changed = true
          return []
        }
        found.add(item.id)
        const position = isDesktopPosition(item.position) ? item.position : undefined
        if (item.type === 'app' && item.title === app.title && item.icon === app.icon &&
          Object.keys(item).every(key => key === 'position' || Object.hasOwn(app, key)) &&
          item.position === position) return [item]

        changed = true
        return [position ? { ...app, position } : { ...app }]
      }
      const children = item.children && visit(item.children, false)
      if (children === item.children) return [item]
      changed = true
      return [{ ...item, children }]
    })
    return changed ? next : items
  }
  const pages = layout.pages.map(page => visit(page, true))
  const missing = SYSTEM_APPS.filter(app => !found.has(app.id))
  if (missing.length) pages[0] = [...(pages[0] ?? []), ...missing.map(app => ({ ...app }))]
  return pages.every((page, index) => page === layout.pages[index]) ? layout : { pages }
}
