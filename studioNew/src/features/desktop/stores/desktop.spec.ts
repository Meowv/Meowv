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

it('folds a persisted Dock into the first page and empties the dock', () => {
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: [[link('first')]], dock: [link('docked-a'), link('docked-b')] },
    pendingSync: false,
  })

  // Nothing may be stranded in a dock that is no longer rendered.
  expect(desktop.layout.dock).toEqual([])
  expect(desktop.layout.pages).toEqual([[link('first'), link('docked-a'), link('docked-b')]])
  expect(desktop.flatItems.map((item) => item.id)).toEqual(['first', 'docked-a', 'docked-b'])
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
