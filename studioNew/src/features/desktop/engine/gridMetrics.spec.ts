import { describe, expect, it } from 'vitest'
import {
  getDesktopGridMetrics,
  getGridColumns,
  nearestFolderInsertion,
  withVirtualTrailingPage,
} from '../engine/gridMetrics'
import type { DesktopItem } from '@/domain/desktop'

/**
 * 网格度量测试。
 *
 * 每个期望值都来自原 CSS/JS 组合；“整理”这些数字的重构会在此失败，而不是悄悄改变布局。
 */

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
    // 原实现的 `width < 640` 分支先于 `width < 768`，因此 520 落入此分支：
    // (520 - 68) / 4 = 113。
    expect(getDesktopGridMetrics(520, 900)).toEqual({ cellSize: 113, gap: 12 })
  })

  it('shrinks when the viewport is short, even on a wide screen', () => {
    // `isCompactDesktop` 为 width ≥ 768 && (width < 1280 || height ≤ 820)。
    // 1024 已被宽度条件判为紧凑，width ≥ 1024 选择 76/32。
    expect(getDesktopGridMetrics(1024, 800)).toEqual({ cellSize: 76, gap: 32 })
    expect(getDesktopGridMetrics(1200, 700)).toEqual({ cellSize: 76, gap: 32 })
    // 768..1023 的紧凑布局选择 72/28。
    expect(getDesktopGridMetrics(900, 700)).toEqual({ cellSize: 72, gap: 28 })
  })

  it('uses 80px cells with 44px gaps at 1920×1080', () => {
    expect(getDesktopGridMetrics(1920, 1080)).toEqual({ cellSize: 80, gap: 44 })
  })

  it('reaches the full 80px cell only outside the compact band', () => {
    // 1100 仍属紧凑（width < 1280），因此格宽仍为 76。
    expect(getDesktopGridMetrics(1100, 1000)).toEqual({ cellSize: 76, gap: 32 })
    // 1300 且视口较高是首个非紧凑宽度：80/44。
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

describe('nearestFolderInsertion', () => {
  const links: DesktopItem[] = Array.from({ length: 6 }, (_, index) => ({
    id: `link-${index}`, type: 'link', title: `Link ${index}`,
  }))
  const widget: DesktopItem = { id: 'wide', type: 'widget', title: 'Wide', widgetSize: 'large' }

  it('fills the gap skipped by a wide widget without moving its slot', () => {
    expect(nearestFolderInsertion([...links, widget], 8, { col: 6, row: 0 })).toBe(6)
  })

  it('appends for the available slot after the widget or on an empty page', () => {
    expect(nearestFolderInsertion([...links, widget], 8, { col: 4, row: 1 })).toBe(7)
    expect(nearestFolderInsertion([], 8, { col: 7, row: 4 })).toBe(0)
  })

  it('inserts after a sized folder instead of onto its reserved cells', () => {
    const tall: DesktopItem = { id: 'folder-tall', type: 'folder', title: 'Games', widgetSize: 'tall' }
    // 2×4 文件夹占据行首，新项只能插到它之后。
    expect(nearestFolderInsertion([tall], 8, { col: 0, row: 0 })).toBe(1)
  })
})
