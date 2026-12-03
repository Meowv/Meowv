import { isDesktopPosition, WIDGET_SIZE_MAP, type DesktopItem, type DesktopPosition, type WidgetSize } from '@/domain/desktop'

/**
 * 网格度量 —— 转录自原实现的 `getDesktopGridMetrics()`（`Desktop.tsx`，见
 * `docs/baseline/tokens.md` §2）。
 *
 * 都是视口尺寸的纯函数，便于单测，并让 CSS 自定义属性与布局计算使用同一组数值。
 * 原实现把数值同时写在 `index.css` 媒体查询和 JS 辅助函数中，这正是漂移的起点。
 */

export interface GridMetrics {
  /** 方形网格单元的边长（CSS 像素）。 */
  cellSize: number
  /** 单元间距（CSS 像素）。 */
  gap: number
}

/**
 * 给定视口的单元尺寸与间距。逐分支照搬原实现，包括
 * `isCompactDesktop` 的矮视口规则（高度 ≤ 820 时宽屏也缩小单元）。
 */
export function getDesktopGridMetrics(width: number, height: number): GridMetrics {
  const isCompactDesktop = width >= 768 && (width < 1280 || height <= 820)

  if (width >= 540 && width < 768) return { cellSize: 64, gap: 28 }
  if (width < 640) return { cellSize: Math.max(56, (width - 68) / 4), gap: 12 }
  if (width < 768) return { cellSize: 72, gap: 32 }
  if (isCompactDesktop) return { cellSize: width < 1024 ? 72 : 76, gap: width < 1024 ? 28 : 32 }
  return { cellSize: 80, gap: width >= 1280 ? 44 : width >= 1024 ? 40 : 36 }
}

export function getWidgetPixelSize(size: WidgetSize, { cellSize, gap }: GridMetrics) {
  const { cols, rows } = WIDGET_SIZE_MAP[size]
  return { width: cols * cellSize + (cols - 1) * gap, height: rows * cellSize + (rows - 1) * gap }
}

/** 来自 `index.css` 的断点表（`docs/baseline/tokens.md` §2）。 */
const COLUMN_BREAKPOINTS: ReadonlyArray<{ minWidth: number; columns: number }> = [
  { minWidth: 1536, columns: 12 },
  { minWidth: 1280, columns: 10 },
  { minWidth: 1024, columns: 8 },
  { minWidth: 640, columns: 6 },
  { minWidth: 0, columns: 4 },
]

/** 给定视口宽度的网格列数；与 CSS 媒体查询完全一致。 */
export function getGridColumns(width: number): number {
  for (const breakpoint of COLUMN_BREAKPOINTS) {
    if (width >= breakpoint.minWidth) return breakpoint.columns
  }
  return 4
}

/**
 * 实际渲染的页面：存储的页面，加上末页有内容时虚拟出来的空白尾页。
 * 这是原实现类似 iOS 的行为，始终留有可放置的位置；该虚拟页不得持久化
 * （存储空页会在刷新后显示为重复的空白页）。
 */
export function withVirtualTrailingPage(pages: DesktopItem[][]): DesktopItem[][] {
  const last = pages[pages.length - 1]
  if (last && last.length > 0) return [...pages, []]
  return pages
}

/** 桌面网格的实际跨度，和磁贴外框保持一致。 */
export function itemSpan(item: DesktopItem): { cols: number; rows: number } {
  if (item.type === 'widget') return WIDGET_SIZE_MAP[item.widgetSize ?? 'medium'] ?? WIDGET_SIZE_MAP.medium
  if (item.type === 'folder' && item.widgetSize && WIDGET_SIZE_MAP[item.widgetSize]) return WIDGET_SIZE_MAP[item.widgetSize]
  return { cols: 1, rows: 1 }
}

/** 按 CSS Grid 的逐行自动放置顺序，从上一次放置的位置继续找空位。 */
export function createGridPlacement(columns: number) {
  const occupied = new Set<number>()
  let cursor = 0

  function firstFit(cols: number, rows: number): number {
    let cell = cursor
    while (true) {
      const column = cell % columns
      if (column + cols > columns) {
        cell += columns - column
        continue
      }
      if (canReserve(cell, cols, rows)) return cell
      cell++
    }
  }

  function canReserve(cell: number, cols: number, rows: number): boolean {
    if (cell % columns + cols > columns) return false
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (occupied.has(cell + row * columns + col)) return false
      }
    }
    return true
  }

  function occupy(cell: number, cols: number, rows: number): void {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) occupied.add(cell + row * columns + col)
    }
  }

  function place({ cols, rows }: { cols: number; rows: number }): number {
    const width = Math.min(cols, columns)
    cursor = firstFit(width, rows)
    occupy(cursor, width, rows)
    return cursor
  }

  return {
    place,
    reserve(position: DesktopPosition, { cols, rows }: GridSpan): boolean {
      if (position.col >= columns) return false
      const cell = position.row * columns + position.col
      if (!canReserve(cell, cols, rows)) return false
      occupy(cell, cols, rows)
      return true
    },
    nextIconCell: () => firstFit(1, 1),
    isOccupied: (cell: number) => occupied.has(cell),
  }
}

type GridSpan = ReturnType<typeof itemSpan>

export interface GridSlot extends DesktopPosition, GridSpan {}

export function positionAtCell(cell: number, columns: number): DesktopPosition {
  return { col: cell % columns, row: Math.floor(cell / columns) }
}

/** 保留能放下的手动位置，旧布局和窄屏上放不下的项按原顺序落位。 */
export function resolvePageSlots(items: readonly DesktopItem[], columns: number): Map<string, GridSlot> {
  const placement = createGridPlacement(columns)
  const slots = new Map<string, GridSlot>()
  for (const item of items) {
    const span = itemSpan(item)
    if (isDesktopPosition(item.position) && placement.reserve(item.position, span)) {
      slots.set(item.id, { ...item.position, ...span })
    }
  }
  for (const item of items) {
    if (slots.has(item.id)) continue
    const span = itemSpan(item)
    slots.set(item.id, { ...positionAtCell(placement.place(span), columns), ...span })
  }
  return slots
}

export function slotsOverlap(first: GridSlot, second: GridSlot): boolean {
  return first.col < second.col + second.cols && second.col < first.col + first.cols &&
    first.row < second.row + second.rows && second.row < first.row + first.rows
}

export function canDropInSlot(slot: GridSlot, columns: number, slots: ReadonlyMap<string, GridSlot>, ignoredId?: string): boolean {
  if (!isDesktopPosition(slot) || slot.col + slot.cols > columns) return false
  for (const [id, other] of slots) {
    if (id !== ignoredId && slotsOverlap(slot, other)) return false
  }
  return true
}

export function samePosition(first: DesktopPosition | undefined, second: DesktopPosition): boolean {
  return first?.col === second.col && first.row === second.row
}

export function withPosition(item: DesktopItem, { col, row }: DesktopPosition): DesktopItem {
  const position = { col, row }
  return !isDesktopPosition(position) || samePosition(item.position, position) ? item : { ...item, position }
}

/** 页面以顺序持久化。找出插入一格后能落到的原有空位，优先贴近右键位置。 */
export function nearestFolderInsertion(
  items: readonly DesktopItem[],
  columns: number,
  point: { col: number; row: number },
): number {
  const placement = createGridPlacement(columns)
  const candidates = items.map((item) => {
    const free = placement.nextIconCell()
    placement.place(itemSpan(item))
    return free
  })
  candidates.push(placement.nextIconCell())

  let bestIndex = items.length
  let bestDistance = Infinity
  candidates.forEach((cell, index) => {
    if (placement.isOccupied(cell)) return
    const distance = Math.hypot(cell % columns - point.col, Math.floor(cell / columns) - point.row)
    if (distance < bestDistance) {
      bestIndex = index
      bestDistance = distance
    }
  })
  return bestIndex
}
