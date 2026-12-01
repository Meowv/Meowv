import type { DesktopItem } from '@/types/desktop'
import { WIDGET_SIZE_MAP } from '@/types/desktop'

/**
 * 网格度量 —— 转录自原实现的 `getDesktopGridMetrics()`（`Desktop.tsx`，见
 * `docs/baseline/tokens.md` §2）。
 *
 * 都是视口尺寸的纯函数，便于单测，并让 CSS 自定义属性与布局计算使用同一组数值。
 * 原实现把数值同时写在 `index.css` 媒体查询和 JS 辅助函数中，这正是漂移的起点。
 */

interface GridMetrics {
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

/** 项的网格跨度；组件用尺寸预设，其他项一律一格。 */
export function getItemSpan(item: Pick<DesktopItem, 'type' | 'widgetSize'>): { cols: number; rows: number } {
  if (item.type !== 'widget') return { cols: 1, rows: 1 }
  return WIDGET_SIZE_MAP[item.widgetSize ?? 'medium']
}

/**
 * 按行优先顺序计算一页占用的格空间。
 *
 * 用于判断页面是否溢出及占用多少行。它不替代 CSS Grid 自动布局——浏览器仍负责定位——
 * 但让应用无需在每次指针移动时测量 DOM 就能判断容量。
 */
export function measurePage(items: Array<Pick<DesktopItem, 'type' | 'widgetSize'>>, columns: number): { rows: number; cells: number } {
  if (columns <= 0) return { rows: 0, cells: 0 }

  let row = 0
  let col = 0
  let rows = 0

  for (const item of items) {
    const span = getItemSpan(item)
    const cols = Math.min(span.cols, columns)

    // 剩余列不足以容纳跨度时换到下一行。
    if (col + cols > columns) {
      row += 1
      col = 0
    }

    rows = Math.max(rows, row + span.rows)
    col += cols

    if (col >= columns) {
      row += 1
      col = 0
    }
  }

  return { rows, cells: rows * columns }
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
