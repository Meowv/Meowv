import type { DesktopItem, WidgetSize } from '@/domain/desktop'
import { getWidgetDefinition, supportsSize, widgetSizeLabel } from '@/features/widgets'
import type { MenuEntry } from '@/shared/ui/contextMenu'

type Translate = (key: string, params?: Record<string, string | number>) => string

/**
 * 组件右键菜单里的尺寸分组。
 *
 * 仅支持多种尺寸的组件显示分组；当前尺寸在菜单里带勾选态。
 */
export function buildWidgetSizeMenu(item: DesktopItem, t: Translate): MenuEntry[] {
  if (item.type !== 'widget' || !item.widgetType) return []
  const definition = getWidgetDefinition(item.widgetType)
  if (!definition || definition.layout.sizes.length < 2) return []

  const currentSize = item.widgetSize ?? definition.layout.defaultSize
  return definition.layout.sizes.map((size, index) => ({
    id: `size:${size}`,
    label: widgetSizeLabel(size, t),
    divider: index === 0,
    groupLabel: index === 0 ? t('widget.gallery.size') : undefined,
    checked: size === currentSize,
  }))
}

/** 从菜单 id 解析出合法尺寸；非尺寸项或该组件不支持的尺寸返回 null。 */
export function widgetSizeFromMenuId(id: string, item: DesktopItem): WidgetSize | null {
  if (!id.startsWith('size:') || item.type !== 'widget' || !item.widgetType) return null
  const size = id.slice(5) as WidgetSize
  return supportsSize(item.widgetType, size) ? size : null
}
