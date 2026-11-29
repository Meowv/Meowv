import { DESKTOP_LIMITS, isRetiredAppId, isRetiredWidgetType, type DesktopItem, type DesktopLayout } from '@/types/desktop'

export function omitRetiredWidgets(layout: DesktopLayout): DesktopLayout {
  const keep = (items: DesktopItem[]): DesktopItem[] => items.flatMap((item) => {
    if (item.type === 'app' && isRetiredAppId(item.id)) return []
    if (item.type === 'widget' && isRetiredWidgetType(item.widgetType ?? item.widgetConfig?.widgetType)) return []
    return [Array.isArray(item.children) ? { ...item, children: keep(item.children) } : item]
  })
  return { pages: layout.pages.map(keep), dock: keep(layout.dock) }
}

/**
 * Pure layout operations.
 *
 * Every mutation the desktop performs is expressed here as a function from layout → layout, so
 * the correctness rules (no lost items, no duplicates, no cycles, folder collapse) can be tested
 * without mounting a component or touching Pinia.
 *
 * The semantics are transcribed from `layoutStore.ts`; departures are commented where the
 * original had a defect this rewrite must not repeat.
 */

/** Where an item lives. `pageIndex` is `-1` for dock items. */
export interface ItemLocation {
  container: 'page' | 'dock'
  pageIndex: number
  index: number
  parentFolderId?: string
}

/** Iterates every item, depth-first, including folder children. */
export function* walk(items: DesktopItem[]): Generator<DesktopItem> {
  for (const item of items) {
    yield item
    if (item.children && item.children.length > 0) {
      yield* walk(item.children)
    }
  }
}

/** All items across pages and dock, flattened. */
export function allItems(layout: DesktopLayout): DesktopItem[] {
  return [...layout.pages.flatMap((page) => [...walk(page)]), ...walk(layout.dock)]
}

/** Finds an item by id anywhere in the layout. */
export function findItem(layout: DesktopLayout, id: string): DesktopItem | null {
  for (const item of allItems(layout)) {
    if (item.id === id) return item
  }
  return null
}

/** Locates an item, including the id of the folder that directly contains it. */
export function locateItem(layout: DesktopLayout, id: string): ItemLocation | null {
  for (let pageIndex = 0; pageIndex < layout.pages.length; pageIndex++) {
    const found = locateInList(layout.pages[pageIndex]!, id, -1)
    if (found) return { ...found, container: 'page', pageIndex }
  }

  const inDock = locateInList(layout.dock, id, -1)
  if (inDock) return { ...inDock, container: 'dock', pageIndex: -1 }

  return null
}

function locateInList(list: DesktopItem[], id: string, parentFolderId: string | -1): Omit<ItemLocation, 'container' | 'pageIndex'> | null {
  for (let index = 0; index < list.length; index++) {
    const item = list[index]!
    if (item.id === id) {
      const result: Omit<ItemLocation, 'container' | 'pageIndex'> = { index }
      if (typeof parentFolderId === 'string') result.parentFolderId = parentFolderId
      return result
    }

    if (item.children) {
      const nested = locateInList(item.children, id, item.id)
      if (nested) return nested
    }
  }
  return null
}

/** True when `candidateId` is `ancestorId` or inside it. Used to reject cyclic moves. */
export function isSelfOrDescendant(layout: DesktopLayout, ancestorId: string, candidateId: string): boolean {
  if (ancestorId === candidateId) return true
  const ancestor = findItem(layout, ancestorId)
  if (!ancestor?.children) return false
  for (const child of walk(ancestor.children)) {
    if (child.id === candidateId) return true
  }
  return false
}

/**
 * Removes an item from a list.
 *
 * Reproduces the original folder-collapse rule exactly: after removal a folder with **0**
 * remaining children disappears, and a folder with exactly **1** is replaced by that child. This
 * is what makes "drag the second-to-last item out of a folder" behave the way users expect.
 */
export function removeItemFromList(list: DesktopItem[], id: string): { result: DesktopItem[]; removed: DesktopItem | null } {
  let removed: DesktopItem | null = null
  const result: DesktopItem[] = []

  for (const item of list) {
    if (item.id === id) {
      removed = item
      continue
    }

    if (item.children && !removed) {
      const nested = removeItemFromList(item.children, id)
      if (nested.removed) {
        removed = nested.removed

        if (item.type === 'folder') {
          if (nested.result.length === 0) continue
          if (nested.result.length === 1) {
            result.push(nested.result[0]!)
            continue
          }
        }

        result.push({ ...item, children: nested.result })
        continue
      }
    }

    result.push(item)
  }

  return { result, removed }
}

/** Removes from all pages, stopping at the first page that contained the item. */
export function removeFromPages(pages: DesktopItem[][], id: string): { pages: DesktopItem[][]; removed: DesktopItem | null } {
  let removed: DesktopItem | null = null
  const nextPages = pages.map((page) => {
    if (removed) return page
    const result = removeItemFromList(page, id)
    if (result.removed) {
      removed = result.removed
      return result.result
    }
    return page
  })
  return { pages: nextPages, removed }
}

/** Removes from the dock. */
export function removeFromDock(dock: DesktopItem[], id: string): { dock: DesktopItem[]; removed: DesktopItem | null } {
  const result = removeItemFromList(dock, id)
  return { dock: result.result, removed: result.removed }
}

/**
 * Removes an item from wherever it is. Returns the item plus the layout without it.
 *
 * The original had three near-identical copies of this (pages-then-dock, then dock-then-pages);
 * one implementation removes the class of bug where a caller forgets the dock branch.
 */
export function extractItem(
  layout: DesktopLayout,
  id: string,
): { layout: DesktopLayout; removed: DesktopItem | null; from: 'page' | 'dock' | null } {
  const fromPages = removeFromPages(layout.pages, id)
  if (fromPages.removed) {
    return {
      layout: { pages: cleanEmptyPages(fromPages.pages), dock: layout.dock },
      removed: fromPages.removed,
      from: 'page',
    }
  }

  const fromDock = removeFromDock(layout.dock, id)
  if (fromDock.removed) {
    return {
      layout: { pages: layout.pages, dock: fromDock.dock },
      removed: fromDock.removed,
      from: 'dock',
    }
  }

  return { layout, removed: null, from: null }
}

/**
 * Drops pages that became empty.
 *
 * The original removed **any** empty page, which renumbers pages under the user's feet and can
 * silently change which page an item is on. This version only trims trailing empty pages and
 * always keeps at least one page, so a gap the user created in the middle is preserved until the
 * pages are explicitly collapsed.
 */
export function cleanEmptyPages(pages: DesktopItem[][]): DesktopItem[][] {
  let end = pages.length
  while (end > 1 && (pages[end - 1]?.length ?? 0) === 0) {
    end -= 1
  }
  const trimmed = pages.slice(0, Math.max(1, end))
  return trimmed.length > 0 ? trimmed : [[]]
}

/** Appends a child to a folder, searching recursively through a list. */
export function addToFolderInList(list: DesktopItem[], folderId: string, child: DesktopItem): DesktopItem[] {
  return list.map((item) => {
    if (item.id === folderId && item.type === 'folder') {
      return { ...item, children: [...(item.children ?? []), child] }
    }
    if (item.children) {
      return { ...item, children: addToFolderInList(item.children, folderId, child) }
    }
    return item
  })
}

/** Appends a child to a folder anywhere in the layout. */
export function addToFolder(layout: DesktopLayout, folderId: string, child: DesktopItem): DesktopLayout {
  return {
    pages: layout.pages.map((page) => addToFolderInList(page, folderId, child)),
    dock: addToFolderInList(layout.dock, folderId, child),
  }
}

/** Replaces an item's fields, searching recursively. */
export function updateItemInList(list: DesktopItem[], id: string, updates: Partial<DesktopItem>): DesktopItem[] {
  return list.map((item) => {
    if (item.id === id) return { ...item, ...updates }
    if (item.children) return { ...item, children: updateItemInList(item.children, id, updates) }
    return item
  })
}

/** Reorders two siblings inside one folder. */
export function reorderInsideFolderList(list: DesktopItem[], folderId: string, sourceId: string, targetId: string): DesktopItem[] {
  return list.map((item) => {
    if (item.id === folderId && item.type === 'folder' && item.children) {
      const children = [...item.children]
      const from = children.findIndex((child) => child.id === sourceId)
      const to = children.findIndex((child) => child.id === targetId)
      if (from >= 0 && to >= 0) {
        const [moved] = children.splice(from, 1)
        if (moved) children.splice(to, 0, moved)
      }
      return { ...item, children }
    }
    if (item.children) {
      return { ...item, children: reorderInsideFolderList(item.children, folderId, sourceId, targetId) }
    }
    return item
  })
}

/**
 * Inserts `item` so it ends up at `targetIndex` **after** removal of the source.
 *
 * Same-container moves need the adjustment the original computed inline: when the source sat
 * before the target, removing it shifts the target left by one, so inserting at the raw target
 * index lands after it — which is the intended "drop where the target was" behaviour.
 */
export function insertAt(list: DesktopItem[], index: number, item: DesktopItem): DesktopItem[] {
  const clamped = Math.max(0, Math.min(index, list.length))
  return [...list.slice(0, clamped), item, ...list.slice(clamped)]
}

/** Ensures `pages` has at least `pageIndex + 1` pages. */
export function ensurePageCount(pages: DesktopItem[][], pageIndex: number): DesktopItem[][] {
  const next = pages.map((page) => page)
  while (next.length <= pageIndex) next.push([])
  return next
}

/**
 * Returns a deep copy of a layout. Used for undo snapshots.
 *
 * JSON round-trip rather than `structuredClone`: the layout reaching the store is a reactive Vue
 * proxy, and `structuredClone` throws `DataCloneError` on proxies. The payload is plain JSON by
 * contract, so the round-trip is lossless here.
 */
export function cloneLayout(layout: DesktopLayout): DesktopLayout {
  return JSON.parse(JSON.stringify(layout)) as DesktopLayout
}

/** True when two layouts are structurally identical. Used to skip no-op writes. */
export function layoutsEqual(a: DesktopLayout, b: DesktopLayout): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Reorder top-level items for both the drag preview and the committed layout.
 * Returning the same layout lets callers distinguish an invalid drop from a change.
 */
export function reorderLayout(layout: DesktopLayout, sourceId: string, targetId: string): DesktopLayout {
  if (sourceId === targetId) return layout
  const source = locateItem(layout, sourceId)
  const target = locateItem(layout, targetId)
  if (!source || !target || source.parentFolderId || target.parentFolderId) return layout
  if (source.container !== 'dock' && target.container === 'dock' && layout.dock.length >= DESKTOP_LIMITS.maxDockItems) return layout

  const extracted = extractItem(layout, sourceId)
  if (!extracted.removed) return layout
  const pages = extracted.layout.pages.map((page) => [...page])
  const dock = [...extracted.layout.dock]
  if (target.container === 'page') {
    pages[target.pageIndex] = insertAt(pages[target.pageIndex] ?? [], target.index, extracted.removed)
  } else {
    dock.splice(Math.max(0, Math.min(target.index, dock.length)), 0, extracted.removed)
  }
  return { pages: cleanEmptyPages(pages), dock }
}

/** True when a URL already exists in the layout (optionally scoped to one folder). */
export function findDuplicateByUrl(layout: DesktopLayout, url: string, parentFolderId?: string): DesktopItem | null {
  const normalized = url.trim()
  if (normalized === '') return null

  const scope = parentFolderId
    ? (() => {
        const folder = findItem(layout, parentFolderId)
        return folder?.children ? [...walk(folder.children)] : []
      })()
    : allItems(layout)

  for (const item of scope) {
    if (item.type === 'link' && item.url?.trim() === normalized) return item
  }
  return null
}

/**
 * Validates that ids are unique and every item is reachable exactly once.
 *
 * Used by tests and by a development-only assertion after each store mutation: the original could
 * accumulate duplicate ids through merge/undo and then render two icons for one item.
 */
export function findIntegrityProblems(layout: DesktopLayout): string[] {
  const problems: string[] = []
  const seen = new Set<string>()

  const visit = (items: DesktopItem[], path: string): void => {
    items.forEach((item, index) => {
      const at = `${path}[${index}]`
      if (!item.id) problems.push(`${at}: missing id`)
      else if (seen.has(item.id)) problems.push(`${at}: duplicate id '${item.id}'`)
      else seen.add(item.id)

      if (item.type === 'folder') {
        if (!item.children) problems.push(`${at}: folder without children array`)
        else visit(item.children, `${at}.children`)
      } else if (item.children && item.children.length > 0) {
        problems.push(`${at}: non-folder owns children`)
      }
    })
  }

  layout.pages.forEach((page, index) => visit(page, `pages[${index}]`))
  visit(layout.dock, 'dock')

  return problems
}
