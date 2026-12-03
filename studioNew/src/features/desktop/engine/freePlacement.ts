import type { DesktopItem, DesktopLayout, DesktopPosition } from '@/domain/desktop'
import { canDropInSlot, resolvePageSlots, samePosition, slotsOverlap, withPosition } from './gridMetrics'

export function movePageItemToSlot(
  layout: DesktopLayout,
  pageIndex: number,
  id: string,
  position: DesktopPosition,
  columns: number,
): DesktopLayout {
  const page = layout.pages[pageIndex]
  if (!page) return layout
  const slots = resolvePageSlots(page, columns)
  const previous = slots.get(id)
  if (!previous || samePosition(previous, position)) return layout
  if (!canDropInSlot({ ...previous, ...position }, columns, slots, id)) return layout

  const pages = [...layout.pages]
  // 第一次自由落位也记录其他项目当前的格子，避免填补刚空出来的位置。
  pages[pageIndex] = page.map(item => withPosition(item, item.id === id ? position : slots.get(item.id)!))
  return { pages }
}

export function swapPageSlots(
  page: DesktopItem[],
  firstId: string,
  secondId: string,
  columns: number,
): DesktopItem[] {
  const slots = resolvePageSlots(page, columns)
  const first = slots.get(firstId)
  const second = slots.get(secondId)
  if (!first || !second || firstId === secondId) return page
  const movedFirst = { ...first, col: second.col, row: second.row }
  const movedSecond = { ...second, col: first.col, row: first.row }
  slots.delete(firstId)
  slots.delete(secondId)
  if (slotsOverlap(movedFirst, movedSecond) ||
    !canDropInSlot(movedFirst, columns, slots) || !canDropInSlot(movedSecond, columns, slots)) return page
  slots.set(firstId, movedFirst)
  slots.set(secondId, movedSecond)
  return page.map(item => withPosition(item, slots.get(item.id)!))
}
