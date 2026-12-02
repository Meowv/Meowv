import { DESKTOP_LIMITS, WIDGET_TYPES, type WidgetType, type DesktopLayout } from '@/types/desktop'
import { getWidgetDefinition, supportsSize } from '@/features/desktop/registry/widgetRegistry'
import type { WidgetSize } from '@/types/desktop'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'

type BackupResult =
  | { layout: DesktopLayout; itemCount: number }
  | { errorPath: string }

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function readLayoutBackup(raw: unknown): BackupResult {
  if (!record(raw) || !record(raw.layout) || !Array.isArray(raw.layout.pages)
    || 'dock' in raw.layout || raw.layout.pages.length === 0 || raw.layout.pages.length > DESKTOP_LIMITS.maxPages) {
    return { errorPath: 'layout.pages' }
  }

  if (new TextEncoder().encode(JSON.stringify(raw.layout)).byteLength > DESKTOP_LIMITS.maxLayoutJsonBytes)
    return { errorPath: 'layout' }
  const ids = new Set<string>()
  const keys = new Set(['id','type','title','url','icon','iconColor','children','widgetType','widgetSize','widgetConfig','widgetOpacity'])
  function itemError(value: unknown, path: string, depth: number): string | null {
    if (!record(value) || depth > DESKTOP_LIMITS.maxFolderDepth) return path
    const extra = Object.keys(value).find(key => !keys.has(key))
    if (extra) return path + '.' + extra
    if (typeof value.id !== 'string' || !value.id || value.id.length > 128 || ids.has(value.id)
      || ids.size >= DESKTOP_LIMITS.maxItems) return path + '.id'
    if (typeof value.title !== 'string' || value.title.length > 256) return path + '.title'
    if (!['link', 'app', 'folder', 'widget'].includes(String(value.type))) return path + '.type'
    if ((value.type === 'link' || value.url !== undefined) && (!isAllowedLinkUrl(value.url) || String(value.url).length > 4096)) return path + '.url'
    if (value.icon !== undefined && (typeof value.icon !== 'string' || value.icon.length > 8192)) return path + '.icon'
    if (value.iconColor !== undefined && typeof value.iconColor !== 'string') return path + '.iconColor'
    if (value.widgetOpacity !== undefined && (!Number.isInteger(value.widgetOpacity) ||
      Number(value.widgetOpacity) < 0 || Number(value.widgetOpacity) > 100)) return path + '.widgetOpacity'
    if (value.type === 'widget') {
      const type = value.widgetType as WidgetType
      if (!WIDGET_TYPES.includes(type)) return path + '.widgetType'
      if (value.widgetSize !== undefined && !supportsSize(type, value.widgetSize as WidgetSize))
        return path + '.widgetSize'
      if (value.widgetConfig !== undefined) {
        const config = value.widgetConfig
        if (!record(config) || config.widgetType !== type) return path + '.widgetConfig'
        const fields = new Set(['widgetType', ...getWidgetDefinition(type)!.configFields.map(field => field.key)])
        if (Object.entries(config).some(([key, v]) => !fields.has(key) || typeof v !== 'string'))
          return path + '.widgetConfig'
        if (type === 'stickyNote' && Array.from(String(config.content ?? '')).length > DESKTOP_LIMITS.maxStickyNoteCodePoints)
          return path + '.widgetConfig.content'
      }
    }
    ids.add(value.id)
    if (value.children === undefined) return null
    if (value.type !== 'folder' || !Array.isArray(value.children)) return path + '.children'
    return listError(value.children, path + '.children', depth + 1)
  }

  function listError(values: unknown[], path: string, depth: number): string | null {
    for (const [index, item] of values.entries()) {
      const error = itemError(item, `${path}[${index}]`, depth)
      if (error) return error
    }
    return null
  }

  for (const [index, page] of raw.layout.pages.entries()) {
    const path = `layout.pages[${index}]`
    if (!Array.isArray(page)) return { errorPath: path }
    const error = listError(page, path, 1)
    if (error) return { errorPath: error }
  }

  return { layout: { pages: raw.layout.pages }, itemCount: ids.size }
}
