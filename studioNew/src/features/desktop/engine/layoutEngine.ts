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
 * 把所有 Dock 项移到第一页并清空 Dock。
 *
 * Dock 栏已不存在，残留在 `dock` 的项永远不会渲染。旧客户端写入的本地与云端布局
 * 仍含 Dock 项；追加到第一页可保持可见、可拖动且顺序不变。
 * `dock` 仍留在数据契约中，因为 API 信封与旧版导入器还会使用它。
 */
export function absorbDockIntoPages(layout: DesktopLayout): DesktopLayout {
  if (layout.dock.length === 0) return layout
  const pages = layout.pages.length > 0 ? layout.pages.map((page) => [...page]) : [[]]
  pages[0] = [...pages[0]!, ...layout.dock]
  return { pages, dock: [] }
}

/**
 * 纯布局操作。
 *
 * 桌面的每次变更都表达为 layout → layout 的函数，
 * 因此正确性规则（不丢项、不重复、不成环、文件夹折叠）无需挂载组件或 Pinia 即可测试。
 *
 * 语义转录自 `layoutStore.ts`；与原实现不同的地方会在调用点注释说明。
 */

/** 项所在位置。Dock 项的 `pageIndex` 为 `-1`。 */
interface ItemLocation {
  container: 'page' | 'dock'
  pageIndex: number
  index: number
  parentFolderId?: string
}

/** 深度优先遍历所有项，包括文件夹子项。 */
export function* walk(items: DesktopItem[]): Generator<DesktopItem> {
  for (const item of items) {
    yield item
    if (item.children && item.children.length > 0) {
      yield* walk(item.children)
    }
  }
}

/** 所有页面与 Dock 中的项，展平后的列表。 */
export function allItems(layout: DesktopLayout): DesktopItem[] {
  return [...layout.pages.flatMap((page) => [...walk(page)]), ...walk(layout.dock)]
}

/** 在布局中按 id 查找项。 */
export function findItem(layout: DesktopLayout, id: string): DesktopItem | null {
  for (const item of allItems(layout)) {
    if (item.id === id) return item
  }
  return null
}

/** 定位项及其直接所属文件夹的 id。 */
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

/**
 * 从列表中移除项。
 *
 * 完整复现原实现的文件夹折叠规则：移除后剩余 **0** 个子项的文件夹消失，
 * 恰好剩 **1** 个子项时由该子项取代文件夹。
 * 这让“把倒数第二个子项拖出文件夹”符合用户预期。
 */
function removeItemFromList(list: DesktopItem[], id: string): { result: DesktopItem[]; removed: DesktopItem | null } {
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

/** 从所有页面移除，在第一个包含该项的页面停止。 */
function removeFromPages(pages: DesktopItem[][], id: string): { pages: DesktopItem[][]; removed: DesktopItem | null } {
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

/** 从 Dock 移除。 */
export function removeFromDock(dock: DesktopItem[], id: string): { dock: DesktopItem[]; removed: DesktopItem | null } {
  const result = removeItemFromList(dock, id)
  return { dock: result.result, removed: result.removed }
}

/**
 * 从任意位置移除项，返回该项与移除后的布局。
 *
 * 原实现有三份近似代码（先页面后 Dock、先 Dock 后页面）；
 * 统一实现消除了“调用方漏掉 Dock 分支”这一类 bug。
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
 * 丢弃变空的页面。
 *
 * 原实现删除**任意**空页，导致页码在用户脚下变化，项所在页也悄悄改变。
 * 这里只裁剪末尾空页并始终保留至少一页，
 * 用户在中途留出的空位会保留到显式合并页面为止。
 */
export function cleanEmptyPages(pages: DesktopItem[][]): DesktopItem[][] {
  let end = pages.length
  while (end > 1 && (pages[end - 1]?.length ?? 0) === 0) {
    end -= 1
  }
  const trimmed = pages.slice(0, Math.max(1, end))
  return trimmed.length > 0 ? trimmed : [[]]
}

/** 在列表中递归找到文件夹并追加子项。 */
function addToFolderInList(list: DesktopItem[], folderId: string, child: DesktopItem): DesktopItem[] {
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

/** 在布局任意位置向文件夹追加子项。 */
export function addToFolder(layout: DesktopLayout, folderId: string, child: DesktopItem): DesktopLayout {
  return {
    pages: layout.pages.map((page) => addToFolderInList(page, folderId, child)),
    dock: addToFolderInList(layout.dock, folderId, child),
  }
}

/** 递归查找并替换项的字段。 */
export function updateItemInList(list: DesktopItem[], id: string, updates: Partial<DesktopItem>): DesktopItem[] {
  return list.map((item) => {
    if (item.id === id) return { ...item, ...updates }
    if (item.children) return { ...item, children: updateItemInList(item.children, id, updates) }
    return item
  })
}

/** 重排同一文件夹内的两个同级项。 */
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
 * 插入 `item`，使其在**移除源项之后**位于 `targetIndex`。
 *
 * 同一容器内移动需要原实现内联计算的修正：源项在目标之前时，
 * 移除会让目标左移一位，按原始目标索引插入会落到它后面——
 * 这正是“放到目标原位置”的预期行为。
 */
export function insertAt(list: DesktopItem[], index: number, item: DesktopItem): DesktopItem[] {
  const clamped = Math.max(0, Math.min(index, list.length))
  return [...list.slice(0, clamped), item, ...list.slice(clamped)]
}

/** 确保 `pages` 至少有 `pageIndex + 1` 页。 */
export function ensurePageCount(pages: DesktopItem[][], pageIndex: number): DesktopItem[][] {
  const next = pages.map((page) => page)
  while (next.length <= pageIndex) next.push([])
  return next
}

/**
 * 返回布局的深拷贝，用于撤销快照。
 *
 * 用 JSON 往返而非 `structuredClone`：到达 store 的布局是 Vue 响应式代理，
 * `structuredClone` 会对代理抛 `DataCloneError`。载荷按契约是纯 JSON，往返无损。
 */
export function cloneLayout(layout: DesktopLayout): DesktopLayout {
  return JSON.parse(JSON.stringify(layout)) as DesktopLayout
}

/** 两个布局结构是否相同；用于跳过无变化的写入。 */
export function layoutsEqual(a: DesktopLayout, b: DesktopLayout): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * 为拖拽预览与最终布局重排顶层项。
 * 返回同一布局可让调用方区分无效放置与真实变化。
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

/** URL 是否已在布局中（可限定在某个文件夹内）。 */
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
