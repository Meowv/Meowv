import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type { DesktopItem, DesktopLayout, WidgetConfig, WidgetSize, WidgetType } from '@/types/desktop'
import { DESKTOP_LIMITS, clampStickyNoteContent } from '@/types/desktop'
import {
  addToFolder,
  allItems,
  cleanEmptyPages,
  cloneLayout,
  ensurePageCount,
  extractItem,
  findDuplicateByUrl,
  findItem,
  insertAt,
  locateItem,
  omitRetiredWidgets,
  reorderInsideFolderList,
  reorderLayout,
  updateItemInList,
} from '../engine/layoutEngine'
import { withVirtualTrailingPage } from '../engine/gridMetrics'
import { createDefaultLayout } from '../data/defaultLayout'
import type { ScopedStorage } from '@/core/storage/scopedStorage'

/**
 * Desktop state.
 *
 * Every mutation is a **transaction**: it produces a complete new layout, persists once, and
 * notifies listeners once. Drag previews deliberately do not live here — they are component-local
 * — so a pointer move can never trigger a write or a network call (实施提示词 §6.1).
 *
 * Semantics follow `layoutStore.ts`; the differences are limited to the defects the technical
 * design asks this rewrite to fix, and each one is commented at the call site.
 */

const LOGICAL_KEY = 'layout'
const PERSIST_DEBOUNCE_MS = 250

interface PersistedLayout {
  version: 2
  layout: DesktopLayout
  syncedRevision?: number | null
  pendingSync?: boolean
}

type MutationReason =
  | 'sync'
  | 'add'
  | 'remove'
  | 'update'
  | 'reorder'
  | 'to-dock'
  | 'from-dock'
  | 'to-folder'
  | 'from-folder'
  | 'to-page'
  | 'merge'
  | 'rollback'
  | 'reset'

interface MutationEvent {
  reason: MutationReason
  /** Ids the mutation touched; used by the sync layer to build a delta later. */
  itemIds: string[]
}

export const useDesktopStore = defineStore('desktop', () => {
  const layout = ref<DesktopLayout>(createDefaultLayout())
  const hydrated = ref(false)
  const syncedRevision = ref<number | null>(null)
  const pendingSync = ref(false)
  const currentPage = ref(0)

  /**
   * Undo history. Runtime only — the original persisted it and grew the payload without bound;
   * here it is capped at 10 and never serialized.
   */
  const snapshots = shallowRef<DesktopLayout[]>([])

  const selectedId = ref<string | null>(null)

  let storage: ScopedStorage | null = null
  let persistTimer: number | null = null
  const listeners = new Set<(event: MutationEvent) => void>()
  const persistFailureListeners = new Set<() => void>()
  const persistError = ref<string | null>(null)
  /** Layout before the current batch of commits, used to undo a failed write. */
  let previousLayout: DesktopLayout | null = null
  let commitVersion = 0

  // -------------------------------------------------------------------------
  // Derived
  // -------------------------------------------------------------------------

  /** Pages as rendered: stored pages plus a virtual trailing empty page when the last is full. */
  const visiblePages = computed(() => withVirtualTrailingPage(layout.value.pages))

  const totalPages = computed(() => visiblePages.value.length)

  const dock = computed(() => layout.value.dock)

  const canRollback = computed(() => snapshots.value.length > 0)

  const isDockFull = computed(() => layout.value.dock.length >= DESKTOP_LIMITS.maxDockItems)

  const flatItems = computed(() => allItems(layout.value))

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------

  function onMutation(listener: (event: MutationEvent) => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  function onPersistFailure(listener: () => void): () => void {
    persistFailureListeners.add(listener)
    return () => persistFailureListeners.delete(listener)
  }

  function emit(reason: MutationReason, itemIds: string[]): void {
    const event: MutationEvent = { reason, itemIds }
    for (const listener of listeners) listener(event)
  }

  function readStorage(target: ScopedStorage | null): Promise<PersistedLayout | null> {
    return target?.getJson<PersistedLayout>(LOGICAL_KEY) ?? Promise.resolve(null)
  }

  function restoreStorage(target: ScopedStorage | null, persisted: PersistedLayout | null): void {
    storage = target
    const fallback = createDefaultLayout()
    const saved = persisted?.layout
    layout.value = saved && Array.isArray(saved.pages) && Array.isArray(saved.dock)
      ? omitRetiredWidgets({ pages: saved.pages.length > 0 ? saved.pages : [[]], dock: saved.dock })
      : fallback
    const storedRevision = persisted?.syncedRevision
    syncedRevision.value = typeof storedRevision === 'number' && Number.isSafeInteger(storedRevision) && storedRevision >= 0
      ? storedRevision
      : null
    pendingSync.value = typeof persisted?.pendingSync === 'boolean'
      ? persisted.pendingSync
      : JSON.stringify(layout.value) !== JSON.stringify(fallback)
    snapshots.value = []
    selectedId.value = null
    currentPage.value = 0
    previousLayout = null
    persistError.value = null
    hydrated.value = true
  }

  function acknowledgeSync(revision: number, saved: DesktopLayout): void {
    syncedRevision.value = revision
    if (layout.value === saved) pendingSync.value = false
    schedulePersist()
  }

  function schedulePersist(): void {
    if (persistTimer !== null) clearTimeout(persistTimer)
    const version = commitVersion
    persistTimer = setTimeout(() => {
      persistTimer = null
      void flush().catch((error: unknown) => {
        // A newer commit already scheduled its own write; its result decides the final state.
        if (version !== commitVersion) return
        const rollback = previousLayout
        previousLayout = null
        if (rollback) layout.value = rollback
        persistError.value = error instanceof Error ? error.message : String(error)
        for (const listener of persistFailureListeners) listener()
      })
    }, PERSIST_DEBOUNCE_MS) as unknown as number
  }

  /** Writes immediately. Called on page hide and before an explicit export. */
  async function flush(): Promise<void> {
    if (persistTimer !== null) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
    if (!storage) return

    const payload: PersistedLayout = {
      version: 2,
      layout: layout.value,
      syncedRevision: syncedRevision.value,
      pendingSync: pendingSync.value,
    }
    await storage.setJson(LOGICAL_KEY, payload)
    previousLayout = null
    persistError.value = null
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  /** Normalises a widget config the same way the original's `sanitizeWidgetConfig` did. */
  function sanitizeItem(item: DesktopItem): DesktopItem {
    if (item.type !== 'widget') return item
    if (item.widgetConfig?.widgetType !== 'stickyNote') return item

    const content = item.widgetConfig.content ?? ''
    const clamped = clampStickyNoteContent(content)
    if (clamped === content) return item

    return { ...item, widgetConfig: { ...item.widgetConfig, content: clamped } }
  }

  function commit(next: DesktopLayout, reason: MutationReason, itemIds: string[] = []): void {
    if (previousLayout === null) previousLayout = layout.value
    commitVersion += 1
    layout.value = next
    currentPage.value = Math.min(currentPage.value, Math.max(0, visiblePages.value.length - 1))
    if (reason !== 'sync') pendingSync.value = true
    schedulePersist()
    emit(reason, itemIds)
  }

  function nextId(prefix: string): string {
    const suffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    return `${prefix}-${suffix}`
  }

  // -------------------------------------------------------------------------
  // Snapshots
  // -------------------------------------------------------------------------

  /** Captures the current layout for rollback. Keeps only the newest 10. */
  function saveSnapshot(value: DesktopLayout = layout.value): void {
    const snapshot = cloneLayout(value)
    snapshots.value = [...snapshots.value, snapshot].slice(-DESKTOP_LIMITS.maxSnapshots)
  }

  /** Restores the newest snapshot. Returns false when there is nothing to restore. */
  function rollback(): boolean {
    const list = [...snapshots.value]
    const previous = list.pop()
    if (!previous) return false
    snapshots.value = list
    commit(cloneLayout(previous), 'rollback')
    return true
  }

  /** Resets to the default layout, keeping an undo point. */
  function resetToDefault(): void {
    saveSnapshot()
    const fresh = createDefaultLayout()
    currentPage.value = 0
    commit(fresh, 'reset')
  }

  // -------------------------------------------------------------------------
  // CRUD
  // -------------------------------------------------------------------------

  /** Finds an existing link with the same URL, for the "already on the desktop" prompt. */
  function checkDuplicate(url: string, parentFolderId?: string): DesktopItem | null {
    return findDuplicateByUrl(layout.value, url, parentFolderId)
  }

  /**
   * Adds an item. Returns the conflicting item when the URL already exists, or null on success.
   *
   * The original returned the duplicate so the caller could offer "open it instead"; that contract
   * is preserved because the add dialog depends on it.
   */
  function addItem(item: DesktopItem, pageIndex?: number, parentFolderId?: string): DesktopItem | null {
    if (item.url) {
      const duplicate = findDuplicateByUrl(layout.value, item.url, parentFolderId)
      if (duplicate) return duplicate
    }

    const safe = sanitizeItem(item)

    if (parentFolderId) {
      commit(addToFolder(layout.value, parentFolderId, safe), 'add', [safe.id])
      return null
    }

    const targetPage = pageIndex ?? Math.max(0, layout.value.pages.length - 1)
    const pages = ensurePageCount(layout.value.pages, targetPage)
    pages[targetPage] = [...pages[targetPage]!, safe]

    commit({ pages, dock: layout.value.dock }, 'add', [safe.id])
    return null
  }

  /** Adds a widget to a page. Ids follow the original `widget-${type}-${timestamp}` shape. */
  function addWidget(
    widgetType: WidgetType,
    widgetSize: WidgetSize,
    config: WidgetConfig,
    pageIndex?: number,
  ): void {
    const item: DesktopItem = {
      id: nextId(`widget-${widgetType}`),
      type: 'widget',
      title: widgetType.charAt(0).toUpperCase() + widgetType.slice(1),
      widgetType,
      widgetSize,
      widgetConfig: config,
    }
    addItem(item, pageIndex)
  }

  function removeItem(id: string): void {
    const extracted = extractItem(layout.value, id)
    if (!extracted.removed) return
    if (selectedId.value === id) selectedId.value = null
    commit(extracted.layout, 'remove', [id])
  }

  function updateItem(id: string, updates: Partial<DesktopItem>): void {
    // Sanitize on the way in, not on the way out: the original applied `sanitizeDesktopItem` inside
    // its list updater, which is why an over-long sticky note was clamped there and not here.
    const apply = (list: DesktopItem[]): DesktopItem[] =>
      updateItemInList(list, id, updates).map((item) => (item.id === id ? sanitizeItem(item) : item))

    const pages = layout.value.pages.map((page) => apply(page))
    const dock = apply(layout.value.dock)
    commit({ pages, dock }, 'update', [id])
  }

  /** Updates only a widget's config, merging with the existing values. */
  function updateWidgetConfig(id: string, config: Partial<WidgetConfig>): void {
    const item = findItem(layout.value, id)
    if (!item || item.type !== 'widget') return

    const merged = { ...item.widgetConfig, ...config } as WidgetConfig
    updateItem(id, { widgetConfig: merged })
  }

  function moveToDock(id: string): boolean {
    if (layout.value.dock.some((item) => item.id === id)) {
      // Already in the dock: treat as a no-op rather than appending a second copy.
      return true
    }
    if (layout.value.dock.length >= DESKTOP_LIMITS.maxDockItems) return false

    const extracted = extractItem(layout.value, id)
    if (!extracted.removed) return false
    // Append to the layout *after* extraction, not to the pre-extraction dock: using the old array
    // duplicates the item when it came from the dock in the first place (found by the 100-op run).
    commit(
      { pages: cleanEmptyPages(extracted.layout.pages), dock: [...extracted.layout.dock, extracted.removed] },
      'to-dock',
      [id],
    )
    return true
  }

  function moveFromDock(id: string, pageIndex?: number): void {
    const targetPage = Math.max(0, pageIndex ?? layout.value.pages.length - 1)
    const pages = ensurePageCount(layout.value.pages, targetPage)

    const dockResult = layout.value.dock.filter((item) => item.id !== id)
    if (dockResult.length === layout.value.dock.length) return
    const moved = layout.value.dock.find((item) => item.id === id)
    if (!moved) return

    pages[targetPage] = [...pages[targetPage]!, moved]
    commit({ pages, dock: dockResult }, 'from-dock', [id])
  }

  /**
   * Reorders within or across containers.
   *
   * Faithful port of the original algorithm, including the Dock capacity fallback: dropping a page
   * item into a full Dock puts it back where it came from instead of silently deleting it.
   */
  function reorder(sourceId: string, targetId: string): void {
    const next = reorderLayout(layout.value, sourceId, targetId)
    if (next !== layout.value) commit(next, 'reorder', [sourceId, targetId])
  }

  /** Moves an item into an existing folder. Widgets and folders are rejected, as in the original. */
  function moveToFolder(sourceId: string, folderId: string): boolean {
    if (sourceId === folderId) return false

    const source = findItem(layout.value, sourceId)
    if (!source || source.type === 'widget' || source.type === 'folder') return false

    const folder = findItem(layout.value, folderId)
    if (!folder || folder.type !== 'folder') return false

    // Already a direct child: extracting it would leave the folder with ≤1 child, which collapses
    // the folder, and re-adding to a folder that no longer exists would silently drop the item.
    // This is a data-loss path the original had; it is a no-op here.
    if (folder.children?.some((child) => child.id === sourceId)) return false

    const extracted = extractItem(layout.value, sourceId)
    if (!extracted.removed) return false

    // The folder may itself have collapsed while extracting (if the source was its sibling's only
    // company). Abort without committing, since nothing has been written yet.
    if (!findItem(extracted.layout, folderId)) return false

    const withChild = addToFolder(extracted.layout, folderId, extracted.removed)
    commit({ pages: cleanEmptyPages(withChild.pages), dock: withChild.dock }, 'to-folder', [sourceId, folderId])
    return true
  }

  /** Moves an item to a specific page, optionally at a specific index. */
  function moveToPage(sourceId: string, pageIndex: number, insertIndex?: number): void {
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= DESKTOP_LIMITS.maxPages) return
    const extracted = extractItem(layout.value, sourceId)
    if (!extracted.removed) return

    const pages = ensurePageCount(extracted.layout.pages, pageIndex)
    const page = pages[pageIndex] ?? []
    pages[pageIndex] = insertIndex === undefined ? [...page, extracted.removed] : insertAt(page, insertIndex, extracted.removed)

    commit({ pages: cleanEmptyPages(pages), dock: extracted.layout.dock }, 'to-page', [sourceId])
  }

  function reorderInsideFolder(folderId: string, sourceId: string, targetId: string): void {
    if (sourceId === targetId) return
    const pages = layout.value.pages.map((page) => reorderInsideFolderList(page, folderId, sourceId, targetId))
    const dock = reorderInsideFolderList(layout.value.dock, folderId, sourceId, targetId)
    commit({ pages, dock }, 'reorder', [sourceId, targetId])
  }

  /** Pulls an item out of a folder onto a page. */
  function moveOutOfFolder(sourceId: string, folderId: string, pageIndex?: number): void {
    const folder = findItem(layout.value, folderId)
    if (!folder?.children?.some((child) => child.id === sourceId)) return

    const extracted = extractItem(layout.value, sourceId)
    if (!extracted.removed) return

    const targetPage = Math.max(0, pageIndex ?? extracted.layout.pages.length - 1)
    const pages = ensurePageCount(extracted.layout.pages, targetPage)
    pages[targetPage] = [...pages[targetPage]!, extracted.removed]

    commit({ pages: cleanEmptyPages(pages), dock: extracted.layout.dock }, 'from-folder', [sourceId, folderId])
  }

  /**
   * Merges two sibling items into a new folder placed where the target was.
   *
   * The original named children `[target, source]`, i.e. the item that was hovered comes first.
   * Preserved because it determines the icon shown on the folder cover.
   */
  function mergeToNewFolder(sourceId: string, targetId: string): boolean {
    if (sourceId === targetId) return false

    const target = locateItem(layout.value, targetId)
    if (!target) return false

    const sourceItem = findItem(layout.value, sourceId)
    const targetItem = findItem(layout.value, targetId)
    if (!sourceItem || !targetItem) return false
    if (sourceItem.type === 'widget' || targetItem.type === 'widget') return false
    if (sourceItem.type === 'folder' || targetItem.type === 'folder') return false

    const extractedSource = extractItem(layout.value, sourceId)
    if (!extractedSource.removed) return false

    const extractedTarget = extractItem(extractedSource.layout, targetId)
    if (!extractedTarget.removed) return false

    const folder: DesktopItem = {
      id: nextId('folder'),
      type: 'folder',
      title: extractedTarget.removed.title || extractedSource.removed.title || 'New Folder',
      children: [extractedTarget.removed, extractedSource.removed],
    }

    const pages = extractedTarget.layout.pages.map((page) => [...page])
    const dock = [...extractedTarget.layout.dock]

    if (target.container === 'page') {
      const page = pages[target.pageIndex] ?? []
      pages[target.pageIndex] = insertAt(page, Math.min(target.index, page.length), folder)
    } else {
      dock.splice(Math.min(target.index, dock.length), 0, folder)
    }

    commit({ pages: cleanEmptyPages(pages), dock }, 'merge', [sourceId, targetId, folder.id])
    return true
  }

  // -------------------------------------------------------------------------
  // Navigation / selection
  // -------------------------------------------------------------------------

  function setCurrentPage(page: number): void {
    const clamped = Math.max(0, Math.min(page, totalPages.value - 1))
    currentPage.value = clamped
  }

  function select(id: string | null): void {
    selectedId.value = id
  }

  /** Replaces the whole layout, e.g. after importing a legacy file. */
  function replaceLayout(next: DesktopLayout, reason: MutationReason = 'reset'): void {
    saveSnapshot()
    currentPage.value = 0
    commit(
      {
        pages: next.pages.length > 0 ? next.pages : [[]],
        dock: next.dock,
      },
      reason,
      [],
    )
  }

  return {
    // state
    layout,
    hydrated,
    persistError,
    syncedRevision,
    pendingSync,
    currentPage,
    selectedId,
    // derived
    visiblePages,
    totalPages,
    dock,
    canRollback,
    isDockFull,
    flatItems,
    // lifecycle
    readStorage,
    restoreStorage,
    acknowledgeSync,
    flush,
    onMutation,
    onPersistFailure,
    // snapshots
    saveSnapshot,
    rollback,
    resetToDefault,
    // crud
    checkDuplicate,
    addItem,
    addWidget,
    removeItem,
    updateItem,
    updateWidgetConfig,
    moveToDock,
    moveFromDock,
    reorder,
    moveToFolder,
    moveToPage,
    reorderInsideFolder,
    moveOutOfFolder,
    mergeToNewFolder,
    replaceLayout,
    // navigation
    setCurrentPage,
    select,
  }
})
