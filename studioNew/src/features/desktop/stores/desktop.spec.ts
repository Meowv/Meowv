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

  // 任何项都不能滞留在已不再渲染的 Dock 中。
  expect(desktop.layout.dock).toEqual([])
  expect(desktop.layout.pages).toEqual([[link('first'), link('docked-a'), link('docked-b')]])
  expect(desktop.flatItems.map((item) => item.id)).toEqual(['first', 'docked-a', 'docked-b'])
})

it('restores old null pages as empty pages at the same indices', () => {
  const desktop = useDesktopStore()
  const pages = [[link('first')], null, [link('last')]]
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: pages as never, dock: [] },
    pendingSync: false,
  })

  expect(desktop.layout.pages).toEqual([[link('first')], [], [link('last')]])
  expect(desktop.flatItems).toEqual([link('first'), link('last')])
  expect(desktop.pendingSync).toBe(false)
})

it('merges links on the last page with an empty page before it', () => {
  const desktop = useDesktopStore()
  const source = { ...link('source'), unknownFields: { sourceField: true } }
  const target = { ...link('target'), unknownFields: { targetField: true } }
  const onMutation = vi.fn()
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: [[link('first')], [], [source, target]], dock: [] },
    pendingSync: false,
  })
  desktop.setCurrentPage(2)
  desktop.onMutation(onMutation)

  expect(desktop.mergeToNewFolder(source.id, target.id)).toBe(true)
  const folder = desktop.layout.pages[2]?.[0]
  expect(folder).toMatchObject({ type: 'folder', title: target.title, children: [target, source] })
  expect(JSON.parse(JSON.stringify(desktop.layout.pages))).toEqual([[link('first')], [], [folder]])
  expect(desktop.currentPage).toBe(2)
  expect(desktop.pendingSync).toBe(true)
  expect(onMutation).toHaveBeenCalledExactlyOnceWith({ reason: 'merge', itemIds: [source.id, target.id, folder!.id] })
})

it('replaces the target slot after a source earlier on the page is removed', () => {
  const desktop = useDesktopStore()
  const before = link('before')
  const after = link('after')
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: [[link('source'), before, link('target'), after]], dock: [] },
  })

  expect(desktop.mergeToNewFolder('source', 'target')).toBe(true)
  expect(desktop.layout.pages).toEqual([[before, expect.objectContaining({ type: 'folder' }), after]])
})

it('allows a merge that brings the total to the item limit', () => {
  const desktop = useDesktopStore()
  const fillers: DesktopItem = {
    id: 'fillers', title: 'Fillers', type: 'folder',
    children: Array.from({ length: DESKTOP_LIMITS.maxItems - 4 }, (_, i) => link(`filler-${i}`)),
  }
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: [[link('source'), link('target'), fillers]], dock: [] },
  })

  expect(desktop.canCreateFolderByMerge).toBe(true)
  expect(desktop.mergeToNewFolder('source', 'target')).toBe(true)
  expect(desktop.flatItems).toHaveLength(DESKTOP_LIMITS.maxItems)
  expect(desktop.canCreateFolderByMerge).toBe(false)
})

it('rejects a merge over the item limit and allows moving into an existing folder', () => {
  const desktop = useDesktopStore()
  const fillers: DesktopItem = {
    id: 'fillers', title: 'Fillers', type: 'folder',
    children: Array.from({ length: DESKTOP_LIMITS.maxItems - 3 }, (_, i) => link(`filler-${i}`)),
  }
  const onMutation = vi.fn()
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: [[link('source'), link('target'), fillers]], dock: [] },
    pendingSync: false,
  })
  desktop.onMutation(onMutation)
  const before = desktop.layout

  expect(desktop.canCreateFolderByMerge).toBe(false)
  expect(desktop.mergeToNewFolder('source', 'target')).toBe(false)
  expect(desktop.layout).toBe(before)
  expect(desktop.pendingSync).toBe(false)
  expect(onMutation).not.toHaveBeenCalled()

  expect(desktop.moveToFolder('source', fillers.id)).toBe(true)
  expect(desktop.flatItems).toHaveLength(DESKTOP_LIMITS.maxItems)
  expect(desktop.layout.pages[0]?.[1]?.children?.at(-1)).toEqual(link('source'))
})

it('counts the source folder folding when a merge starts at the item limit', () => {
  const desktop = useDesktopStore()
  const remaining = link('remaining')
  const sourceFolder: DesktopItem = { id: 'folder', title: 'Folder', type: 'folder', children: [link('source'), remaining] }
  const fillers: DesktopItem = {
    id: 'fillers', title: 'Fillers', type: 'folder',
    children: Array.from({ length: DESKTOP_LIMITS.maxItems - 5 }, (_, i) => link(`filler-${i}`)),
  }
  desktop.restoreStorage(null, {
    version: 2,
    layout: { pages: [[sourceFolder, fillers], [], [link('target')]], dock: [] },
  })

  expect(desktop.flatItems).toHaveLength(DESKTOP_LIMITS.maxItems)
  expect(desktop.mergeToNewFolder('source', 'target')).toBe(true)
  expect(desktop.layout.pages).toEqual([
    [remaining, fillers],
    [],
    [expect.objectContaining({ type: 'folder', children: [link('target'), link('source')] })],
  ])
  expect(desktop.flatItems).toHaveLength(DESKTOP_LIMITS.maxItems)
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
