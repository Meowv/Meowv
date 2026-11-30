import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { DESKTOP_LIMITS, type DesktopItem } from '@/types/desktop'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { importLegacyLayout } from '@/features/layout-sync/sync/migrate'
import { useDesktopStore } from './desktop'

const link = (id: string): DesktopItem => ({
  id,
  title: id,
  type: 'link',
  url: `https://example.test/${id}`,
})

beforeEach(() => setActivePinia(createPinia()))

it('rolls back a layout change and notifies listeners when persistence fails', async () => {
  vi.useFakeTimers()
  try {
    const storage = new ScopedStorage(
      {
        kind: 'memory',
        async get() { return null },
        async set() { throw new Error('quota exceeded') },
        async remove() {},
        async keys() { return [] },
      },
      { serverOrigin: 'https://example.test', userId: null },
    )
    const desktop = useDesktopStore()
    desktop.restoreStorage(storage, {
      version: 2,
      layout: { pages: [[link('before')]], dock: [] },
      pendingSync: false,
    })
    const before = desktop.layout
    let notifications = 0
    desktop.onPersistFailure(() => { notifications += 1 })

    desktop.addItem(link('after'), 0)
    expect(desktop.layout).not.toBe(before)
    await vi.advanceTimersByTimeAsync(300)

    expect(desktop.layout).toBe(before)
    expect(desktop.persistError).toContain('quota exceeded')
    expect(notifications).toBe(1)
  } finally {
    vi.useRealTimers()
  }
})

it('omits retired widgets from restored layouts and backup imports', () => {
  const saved = {
    pages: [[
      { id: 'stocks', type: 'widget', title: 'Stocks', widgetType: 'stock' },
      { id: 'folder', type: 'folder', title: 'Folder', children: [
        link('kept'),
        { id: 'app-history', type: 'app', title: 'Browser history' },
        { id: 'rates', type: 'widget', title: 'Rates', widgetConfig: { widgetType: 'exchangeRate' } },
      ] },
    ]],
    dock: [
      { id: 'hot', type: 'widget', title: 'Hot', widgetType: 'xiaohongshuHot' },
      { id: 'metrics', type: 'widget', title: 'Monitor', widgetType: 'systemMonitor' },
      { id: 'app-bookmarks', type: 'app', title: 'Browser bookmarks' },
    ],
  }
  const expected = { pages: [[{ id: 'folder', type: 'folder', title: 'Folder', children: [link('kept')] }]], dock: [] }
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, { version: 2, layout: saved as never, pendingSync: false })
  expect(desktop.layout).toEqual(expected)
  expect(desktop.pendingSync).toBe(false)

  const imported = importLegacyLayout(saved, { onUnknownWidget: 'reject' })
  expect(imported.ok).toBe(true)
  expect(imported.stats.removedRetiredItems).toBe(6)
  expect(imported.layout).toEqual(expected)
})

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
