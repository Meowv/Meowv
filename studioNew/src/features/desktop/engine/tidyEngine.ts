import { WIDGET_SIZE_MAP, type DesktopItem } from '@/domain/desktop'

/** 当前项占据的网格跨度；1×1 图标与未设尺寸的文件夹各占一格。 */
export function itemSpan(item: DesktopItem): { cols: number; rows: number } {
  if (item.type === 'widget') return WIDGET_SIZE_MAP[item.widgetSize ?? 'medium']
  if (item.type === 'folder' && item.widgetSize) return WIDGET_SIZE_MAP[item.widgetSize]
  return { cols: 1, rows: 1 }
}

/**
 * 整理一页图标。
 *
 * 桌面位置由「数组顺序 + 网格跨度」决定，没有独立坐标；因此整理就是重排数组：
 * 大组件按原相对顺序优先占位，小图标随后依次填入缝隙，避免出现散乱的空洞。
 * 同尺寸项保持稳定顺序，重复整理结果不变（幂等）。
 */
export function tidyPage(items: readonly DesktopItem[]): DesktopItem[] {
  if (items.length < 2) return [...items]
  return items
    .map((item, index) => ({ item, index, span: itemSpan(item) }))
    .sort((a, b) => {
      const area = b.span.cols * b.span.rows - a.span.cols * a.span.rows
      return area || a.index - b.index
    })
    .map(({ item }) => item)
}

/** 两页项目顺序是否一致；用于避免无变化的整理写入历史。 */
export function sameOrder(a: readonly DesktopItem[], b: readonly DesktopItem[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}
