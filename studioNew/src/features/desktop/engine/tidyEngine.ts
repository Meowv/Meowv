import type { DesktopItem } from '@/domain/desktop'
import { createGridPlacement, itemSpan } from './gridMetrics'

/**
 * 整理一页图标。
 *
 * 记录小组件和已放大的文件夹所在位置，再按原顺序把普通图标填入它们之前的空格。
 * 按行扫描时只填到下一个固定项的起始格之前，固定项始终可以落到原位置。
 */
export function tidyPage(items: readonly DesktopItem[], columns: number): DesktopItem[] {
  const original = createGridPlacement(columns)
  const icons: DesktopItem[] = []
  const fixed: { item: DesktopItem; cell: number; span: ReturnType<typeof itemSpan> }[] = []
  for (const item of items) {
    const span = itemSpan(item)
    const cell = original.place(span)
    if (item.type === 'widget' || span.cols > 1 || span.rows > 1) fixed.push({ item, cell, span })
    else icons.push(item)
  }

  const placement = createGridPlacement(columns)
  const result: DesktopItem[] = []
  let iconIndex = 0
  for (const { item, cell, span } of fixed) {
    while (iconIndex < icons.length && placement.nextIconCell() < cell) {
      result.push(icons[iconIndex++]!)
      placement.place({ cols: 1, rows: 1 })
    }
    result.push(item)
    placement.place(span)
  }
  return result.concat(icons.slice(iconIndex))
}

/** 两页项目顺序是否一致；用于避免无变化的整理写入历史。 */
export function sameOrder(a: readonly DesktopItem[], b: readonly DesktopItem[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}
