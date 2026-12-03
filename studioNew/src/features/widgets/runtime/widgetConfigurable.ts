import type { DesktopItem } from '@/domain/desktop'
import { getWidgetDefinition } from '../registry'

/**
 * 组件是否有可编辑的配置字段。
 *
 * 尺寸已移到右键菜单，因此只由定义中的配置字段或编辑器决定是否打开配置窗口。
 * 非组件（链接、文件夹、应用）不走配置窗口，这里统一返回 false。
 */
export function isWidgetConfigurable(item: DesktopItem): boolean {
  if (item.type !== 'widget' || !item.widgetType) return false
  const definition = getWidgetDefinition(item.widgetType)
  return !!definition && (!!definition.configEditor || (definition.config.fields?.length ?? 0) > 0)
}

