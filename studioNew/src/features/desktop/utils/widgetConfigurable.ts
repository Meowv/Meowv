import type { DesktopItem } from '@/types/desktop'
import { getWidgetDefinition } from '../registry/widgetRegistry'

/**
 * 组件是否有可编辑的配置字段。
 *
 * 尺寸已移到右键菜单，因此只由注册表的 `configFields` 决定是否打开配置窗口。
 * 非组件（链接、文件夹、应用）不走配置窗口，这里统一返回 false。
 */
export function isWidgetConfigurable(item: DesktopItem): boolean {
  if (item.type !== 'widget' || !item.widgetType) return false
  return (getWidgetDefinition(item.widgetType)?.configFields.length ?? 0) > 0
}

/** 右键菜单是否显示“编辑”项：链接与文件夹始终可编辑，系统应用不可。 */
export function canEditItem(item: DesktopItem): boolean {
  if (item.type === 'app') return false
  if (item.type !== 'widget') return true
  return isWidgetConfigurable(item)
}
