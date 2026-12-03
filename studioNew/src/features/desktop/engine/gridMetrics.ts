import { WIDGET_SIZE_MAP, type DesktopItem, type WidgetSize } from '@/domain/desktop'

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

/** 页面以顺序持久化。找出插入一格后能落到的原有空位，优先贴近右键位置。 */
export function nearestFolderInsertion(
  items: readonly DesktopItem[],
  columns: number,
  point: { col: number; row: number },
): number {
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
      let fits = true
      for (let row = 0; row < rows && fits; row++) {
        for (let col = 0; col < cols; col++) {
          if (occupied.has(cell + row * columns + col)) {
            fits = false
            break
          }
        }
      }
      if (fits) return cell
      cell++
    }
  }

  const candidates = items.map((item) => {
    const free = firstFit(1, 1)
    const { cols, rows } = item.type === 'widget'
      ? WIDGET_SIZE_MAP[item.widgetSize ?? 'medium']
      : item.type === 'folder' && item.widgetSize
        ? WIDGET_SIZE_MAP[item.widgetSize]
        : { cols: 1, rows: 1 }
    const width = Math.min(cols, columns)
    cursor = firstFit(width, rows)
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < width; col++) {
        occupied.add(cursor + row * columns + col)
      }
    }
    return free
  })
  candidates.push(firstFit(1, 1))

  let bestIndex = items.length
  let bestDistance = Infinity
  candidates.forEach((cell, index) => {
    if (occupied.has(cell)) return
    const distance = Math.hypot(cell % columns - point.col, Math.floor(cell / columns) - point.row)
    if (distance < bestDistance) {
      bestIndex = index
      bestDistance = distance
    }
  })
  return bestIndex
}
