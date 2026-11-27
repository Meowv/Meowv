import { describe, expect, it } from 'vitest'
import {
  computeDockLayout,
  getDesktopGridMetrics,
  getGridColumns,
  getItemSpan,
  measurePage,
  withVirtualTrailingPage,
} from '../engine/gridMetrics'
import type { DesktopItem } from '@/types/desktop'

/**
 * Grid and Dock metric tests.
 *
 * Every expectation is a value taken from the original CSS/JS pair, so a refactor that "tidies"
 * these numbers fails here rather than silently changing the layout.
 */

function item(type: DesktopItem['type'], widgetSize?: DesktopItem['widgetSize']): Pick<DesktopItem, 'type' | 'widgetSize'> {
  return widgetSize ? { type, widgetSize } : { type }
}

describe('getDesktopGridMetrics', () => {
  it('uses 64/28 for the 540–767 band', () => {
    expect(getDesktopGridMetrics(600, 900)).toEqual({ cellSize: 64, gap: 28 })
  })

  it('derives a fluid cell size below 540', () => {
    // max(56, (width - 68) / 4)
    expect(getDesktopGridMetrics(400, 800)).toEqual({ cellSize: 83, gap: 12 })
    expect(getDesktopGridMetrics(300, 800)).toEqual({ cellSize: 58, gap: 12 })
  })

  it('uses the fluid branch below 540 rather than the 6-column one', () => {
    // The original's `width < 640` branch runs before `width < 768`, so 520 lands here:
    // (520 - 68) / 4 = 113.
    expect(getDesktopGridMetrics(520, 900)).toEqual({ cellSize: 113, gap: 12 })
  })

  it('shrinks when the viewport is short, even on a wide screen', () => {
    // `isCompactDesktop` is width ≥ 768 && (width < 1280 || height ≤ 820).
    // At 1024 the width test already makes it compact, and width ≥ 1024 selects 76/32.
    expect(getDesktopGridMetrics(1024, 800)).toEqual({ cellSize: 76, gap: 32 })
    expect(getDesktopGridMetrics(1200, 700)).toEqual({ cellSize: 76, gap: 32 })
    // 768..1023 compact selects 72/28.
    expect(getDesktopGridMetrics(900, 700)).toEqual({ cellSize: 72, gap: 28 })
  })

  it('uses 80px cells with 44px gaps at 1920×1080', () => {
    expect(getDesktopGridMetrics(1920, 1080)).toEqual({ cellSize: 80, gap: 44 })
  })

  it('reaches the full 80px cell only outside the compact band', () => {
    // 1100 is still compact (width < 1280), so the cell stays 76.
    expect(getDesktopGridMetrics(1100, 1000)).toEqual({ cellSize: 76, gap: 32 })
    // 1300 with a tall viewport is the first non-compact desktop width: 80/44.
    expect(getDesktopGridMetrics(1300, 1000)).toEqual({ cellSize: 80, gap: 44 })
  })
})

describe('getGridColumns', () => {
  it('matches the CSS breakpoints', () => {
    expect(getGridColumns(390)).toBe(4)
    expect(getGridColumns(640)).toBe(6)
    expect(getGridColumns(1023)).toBe(6)
    expect(getGridColumns(1024)).toBe(8)
    expect(getGridColumns(1280)).toBe(10)
    expect(getGridColumns(1920)).toBe(12)
  })
})

describe('getItemSpan', () => {
  it('gives non-widget items a single cell', () => {
    expect(getItemSpan(item('link'))).toEqual({ cols: 1, rows: 1 })
    expect(getItemSpan(item('folder'))).toEqual({ cols: 1, rows: 1 })
    expect(getItemSpan(item('app'))).toEqual({ cols: 1, rows: 1 })
  })

  it('uses the size map for widgets', () => {
    expect(getItemSpan(item('widget', 'small'))).toEqual({ cols: 2, rows: 1 })
    expect(getItemSpan(item('widget', 'medium'))).toEqual({ cols: 2, rows: 2 })
    expect(getItemSpan(item('widget', 'large'))).toEqual({ cols: 4, rows: 2 })
    expect(getItemSpan(item('widget', 'tall'))).toEqual({ cols: 2, rows: 4 })
    expect(getItemSpan(item('widget', 'xlarge'))).toEqual({ cols: 4, rows: 4 })
  })

  it('defaults a widget without a size to medium', () => {
    expect(getItemSpan(item('widget'))).toEqual({ cols: 2, rows: 2 })
  })
})

describe('measurePage', () => {
  it('counts rows for a single row of icons', () => {
    const page = Array.from({ length: 12 }, () => item('link'))
    expect(measurePage(page, 12)).toEqual({ rows: 1, cells: 12 })
  })

  it('wraps to a new row when the span does not fit', () => {
    // 11 links fill 11 of 12 columns; a 2-column widget cannot fit and starts a new row.
    const page = [...Array.from({ length: 11 }, () => item('link')), item('widget', 'medium')]
    const measured = measurePage(page, 12)
    expect(measured.rows).toBe(3)
  })

  it('accounts for a tall widget occupying four rows', () => {
    const page = [item('widget', 'tall')]
    expect(measurePage(page, 12)).toEqual({ rows: 4, cells: 48 })
  })

  it('clamps a widget wider than the grid to the grid width', () => {
    // A 4-column widget on a 4-column phone grid must not create a phantom column.
    expect(measurePage([item('widget', 'xlarge')], 4)).toEqual({ rows: 4, cells: 16 })
  })

  it('returns zeros for a zero-column grid instead of dividing by zero', () => {
    expect(measurePage([item('link')], 0)).toEqual({ rows: 0, cells: 0 })
  })
})

describe('withVirtualTrailingPage', () => {
  it('appends an empty page when the last page has content', () => {
    const pages = [[{ id: 'a' } as DesktopItem]]
    expect(withVirtualTrailingPage(pages)).toHaveLength(2)
  })

  it('does not append when the last page is already empty', () => {
    const pages = [[{ id: 'a' } as DesktopItem], []]
    expect(withVirtualTrailingPage(pages)).toHaveLength(2)
  })

  it('never mutates the input', () => {
    const pages = [[{ id: 'a' } as DesktopItem]]
    withVirtualTrailingPage(pages)
    expect(pages).toHaveLength(1)
  })
})

describe('computeDockLayout', () => {
  it('never adapts with four or fewer items', () => {
    const layout = computeDockLayout({ itemCount: 4, containerWidth: 800, fallbackWidth: 1280 })
    expect(layout.useAdaptive).toBe(false)
    expect(layout.scrollable).toBe(false)
  })

  it('does not adapt when the base size already fits', () => {
    const layout = computeDockLayout({ itemCount: 6, containerWidth: 1920, fallbackWidth: 1280 })
    expect(layout.useAdaptive).toBe(false)
  })

  it('scrolls instead of shrinking on mobile', () => {
    const layout = computeDockLayout({ itemCount: 15, containerWidth: 390, fallbackWidth: 390 })
    expect(layout.scrollable).toBe(true)
    expect(layout.useAdaptive).toBe(false)
  })

  it('scales icons down on a narrow desktop but keeps them ≥42px', () => {
    const layout = computeDockLayout({ itemCount: 15, containerWidth: 900, fallbackWidth: 900 })
    expect(layout.useAdaptive).toBe(true)
    expect(layout.iconSize).toBeGreaterThanOrEqual(42)
    expect(layout.iconSize).toBeLessThan(60)
    expect(layout.gap).toBeGreaterThanOrEqual(10)
  })

  it('falls back to the minimum set when even the minimum does not fit', () => {
    // 800px wide is a desktop viewport (≥768) where the 42px minimum still overflows.
    const layout = computeDockLayout({ itemCount: 15, containerWidth: 800, fallbackWidth: 800 })
    expect(layout.iconSize).toBe(42)
    expect(layout.gap).toBe(10)
    expect(layout.paddingX).toBe(14)
    expect(layout.paddingY).toBe(8)
    expect(layout.scrollable).toBe(true)
  })

  it('uses the fallback width before the first measurement', () => {
    const withFallback = computeDockLayout({ itemCount: 10, containerWidth: 0, fallbackWidth: 1920 })
    expect(withFallback.useAdaptive).toBe(false)
  })
})
