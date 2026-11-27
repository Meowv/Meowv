import type { DesktopItem } from '@/types/desktop'
import { WIDGET_SIZE_MAP } from '@/types/desktop'

/**
 * Grid and Dock metrics — transcribed from the original `getDesktopGridMetrics()` and
 * `dockAdaptive` memo in `Desktop.tsx` (see `docs/baseline/tokens.md` §2).
 *
 * These are pure functions of viewport size so they can be unit-tested and so the same numbers
 * drive both CSS custom properties and the layout calculations. The original duplicated them
 * between `index.css` media queries and a JS helper, which is exactly how drift starts.
 */

export interface GridMetrics {
  /** Edge length of one square grid cell, in CSS pixels. */
  cellSize: number
  /** Gap between cells, in CSS pixels. */
  gap: number
}

/**
 * Cell size and gap for a viewport. Copied branch-for-branch from the original, including the
 * `isCompactDesktop` short viewport rule (height ≤ 820 shrinks cells even on a wide screen).
 */
export function getDesktopGridMetrics(width: number, height: number): GridMetrics {
  const isCompactDesktop = width >= 768 && (width < 1280 || height <= 820)

  if (width >= 540 && width < 768) return { cellSize: 64, gap: 28 }
  if (width < 640) return { cellSize: Math.max(56, (width - 68) / 4), gap: 12 }
  if (width < 768) return { cellSize: 72, gap: 32 }
  if (isCompactDesktop) return { cellSize: width < 1024 ? 72 : 76, gap: width < 1024 ? 28 : 32 }
  return { cellSize: 80, gap: width >= 1280 ? 44 : width >= 1024 ? 40 : 36 }
}

/** Breakpoint table from `index.css` (`docs/baseline/tokens.md` §2). */
const COLUMN_BREAKPOINTS: ReadonlyArray<{ minWidth: number; columns: number }> = [
  { minWidth: 1536, columns: 12 },
  { minWidth: 1280, columns: 10 },
  { minWidth: 1024, columns: 8 },
  { minWidth: 640, columns: 6 },
  { minWidth: 0, columns: 4 },
]

/** Number of grid columns at a viewport width. Mirrors the CSS media queries exactly. */
export function getGridColumns(width: number): number {
  for (const breakpoint of COLUMN_BREAKPOINTS) {
    if (width >= breakpoint.minWidth) return breakpoint.columns
  }
  return 4
}

/** Grid span of an item. Widgets use their size preset; everything else is one cell. */
export function getItemSpan(item: Pick<DesktopItem, 'type' | 'widgetSize'>): { cols: number; rows: number } {
  if (item.type !== 'widget') return { cols: 1, rows: 1 }
  return WIDGET_SIZE_MAP[item.widgetSize ?? 'medium']
}

/**
 * Cell-space consumed by a page, laid out in row-major order.
 *
 * Used to tell whether a page overflows and how many rows it occupies. It is not a substitute for
 * CSS grid auto-placement — the browser still positions the items — but it lets the app reason
 * about capacity without measuring the DOM on every pointer move.
 */
export function measurePage(items: Array<Pick<DesktopItem, 'type' | 'widgetSize'>>, columns: number): { rows: number; cells: number } {
  if (columns <= 0) return { rows: 0, cells: 0 }

  let row = 0
  let col = 0
  let rows = 0

  for (const item of items) {
    const span = getItemSpan(item)
    const cols = Math.min(span.cols, columns)

    // Wrap to the next row when the span does not fit in the remaining columns.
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

/** Dock sizing decision from the original `dockAdaptive` memo. */
export interface DockLayout {
  /** Icon edge length when adaptive; 0 means "use the stylesheet default". */
  iconSize: number
  gap: number
  paddingX: number
  paddingY: number
  /** True when inline sizing must be applied. */
  useAdaptive: boolean
  /** True when the dock should scroll horizontally instead of shrinking further. */
  scrollable: boolean
}

export interface DockLayoutInput {
  itemCount: number
  /** Measured container width; 0 before first measurement. */
  containerWidth: number
  /** Fallback when `containerWidth` is 0. */
  fallbackWidth: number
}

/**
 * Decides how the Dock fits its items.
 *
 * Behaviour reproduced from the original:
 *   • ≤4 items → never adapt (the stylesheet spacing already fits).
 *   • Fits at base size → no adaptation.
 *   • Mobile and still too wide → scroll horizontally rather than shrink below 42px.
 *   • Desktop → scale icon/gap/padding by the available ratio, floored at 42 / 10 / 14 / 8.
 */
export function computeDockLayout(input: DockLayoutInput): DockLayout {
  const { itemCount: count, containerWidth } = input
  const isMobile = containerWidth > 0 && containerWidth < 768

  const baseIconSize = isMobile ? 56 : 60
  const baseGap = isMobile ? 20 : 24
  const basePaddingX = isMobile ? 20 : 28
  const basePaddingY = isMobile ? 10 : 12

  const idle: DockLayout = {
    iconSize: 0,
    gap: 0,
    paddingX: 0,
    paddingY: 0,
    useAdaptive: false,
    scrollable: false,
  }

  if (count <= 4) return idle

  const availableWidth = (containerWidth || input.fallbackWidth) - 32
  const neededWidth = count * baseIconSize + (count - 1) * baseGap + 2 * basePaddingX

  if (neededWidth <= availableWidth) return idle

  if (isMobile) return { ...idle, scrollable: true }

  const ratio = availableWidth / neededWidth
  const minIconSize = 42
  const minGap = 10
  const minPaddingX = 14

  const minNeededWidth = count * minIconSize + (count - 1) * minGap + 2 * minPaddingX
  if (minNeededWidth > availableWidth) {
    return {
      iconSize: minIconSize,
      gap: minGap,
      paddingX: minPaddingX,
      paddingY: 8,
      useAdaptive: true,
      scrollable: true,
    }
  }

  return {
    iconSize: Math.max(minIconSize, Math.round(baseIconSize * ratio)),
    gap: Math.max(minGap, Math.round(baseGap * ratio)),
    paddingX: Math.max(minPaddingX, Math.round(basePaddingX * ratio)),
    paddingY: Math.max(8, Math.round(basePaddingY * ratio)),
    useAdaptive: true,
    scrollable: false,
  }
}

/**
 * Pages actually rendered: the stored pages plus a virtual trailing empty page when the last one
 * has content. This is the original's iOS-style behaviour that always leaves somewhere to drop an
 * item, and it must not be persisted (a stored empty page would show as a duplicate blank page
 * after a reload).
 */
export function withVirtualTrailingPage(pages: DesktopItem[][]): DesktopItem[][] {
  const last = pages[pages.length - 1]
  if (last && last.length > 0) return [...pages, []]
  return pages
}
