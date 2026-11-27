import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it } from 'vitest'
import { DESKTOP_LIMITS, type DesktopItem } from '@/types/desktop'
import { useDesktopStore } from './desktop'

const link = (id: string): DesktopItem => ({
  id,
  title: id,
  type: 'link',
  url: `https://example.test/${id}`,
})

beforeEach(() => setActivePinia(createPinia()))

it('leaves layout and sync state untouched when a drop cannot fit the Dock', () => {
  const desktop = useDesktopStore()
  const dock = Array.from({ length: DESKTOP_LIMITS.maxDockItems }, (_, index) => link(`dock-${index}`))
  desktop.restoreStorage(null, { version: 2, layout: { pages: [[link('source')]], dock }, pendingSync: false })
  const layout = desktop.layout

  desktop.reorder('source', 'dock-0')
  expect(desktop.moveToDock('source')).toBe(false)
  expect(desktop.layout).toBe(layout)
  expect(desktop.pendingSync).toBe(false)
})

it('rejects invalid page targets and clamps the current page when the layout shrinks', () => {
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: [[link('first')], [link('last')]], dock: [] },
    pendingSync: false,
  })
  desktop.setCurrentPage(2)
  const layout = desktop.layout

  desktop.moveToPage('first', DESKTOP_LIMITS.maxPages)
  desktop.moveToPage('first', Number.NaN)
  expect(desktop.layout).toBe(layout)

  desktop.removeItem('last')
  expect(desktop.currentPage).toBe(1)
  expect(desktop.visiblePages).toHaveLength(2)
})
