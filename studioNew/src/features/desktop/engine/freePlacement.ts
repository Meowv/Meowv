import type { DesktopLayout, DesktopPosition } from '@/domain/desktop'
import { itemSpan, resolvePageSlots, withPosition } from './gridMetrics'
import { resolveReflow, validatePageSlots, type ReflowResult } from './reflowEngine'

export interface PageReflow {
  layout: DesktopLayout
  pageIndex: number
  columns: number
  result: ReflowResult
}

export function planPageReflow(
  layout: DesktopLayout,
  pageIndex: number,
  id: string,
  position: DesktopPosition,
  columns: number,
  slots = resolvePageSlots(layout.pages[pageIndex] ?? [], columns),
): PageReflow {
  return { layout, pageIndex, columns, result: resolveReflow({ slots, sourceId: id, position, columns }) }
}

export function planPageReorder(
  layout: DesktopLayout, pageIndex: number, sourceId: string, targetId: string, columns: number,
): PageReflow | undefined {
  const page = layout.pages[pageIndex]
  if (!page) return undefined
  const slots = resolvePageSlots(page, columns)
  const position = slots.get(targetId)
  return position ? planPageReflow(layout, pageIndex, sourceId, position, columns, slots) : undefined
}

export function applyPageSlots({ layout, pageIndex, columns, result }: PageReflow): DesktopLayout {
  const page = layout.pages[pageIndex]
  if (!page || !result.valid || !result.movedIds.length || result.slots.size !== page.length ||
    !validatePageSlots(result.slots, columns)) return layout

  const nextPage = []
  for (const item of page) {
    const slot = result.slots.get(item.id)
    const span = itemSpan(item)
    if (!slot || span.cols !== slot.cols || span.rows !== slot.rows) return layout
    // 固定仍由自动布局分配的格子，避免放下时有项目自动补入刚空出的格子。
    nextPage.push(withPosition(item, slot))
  }
  const pages = [...layout.pages]
  pages[pageIndex] = nextPage
  return { pages }
}
