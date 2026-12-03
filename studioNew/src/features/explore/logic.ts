/**
 * 探索窗口的纯辅助函数。不依赖 Vue、Pinia 和网络，
 * 无需挂载组件或安装 API 客户端即可单测。
 */

import type { DesktopItem } from '@/domain/desktop'
import type { ExploreSite, PresetCategory, PresetSite } from './types'

/** 窗口先渲染较小的一段，滚动或点击按钮时再增长。 */
export const INITIAL_RENDER_COUNT = 30
const RENDER_INCREMENT = 40
export const SEARCH_LIMIT = 50
export const SEARCH_DEBOUNCE_MS = 300
const SCROLL_LOAD_THRESHOLD_PX = 200

/** 按 `sort_order` 排序，不修改响应数组。 */
export function sortBySortOrder<T extends { sort_order: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.sort_order - b.sort_order)
}

/**
 * 规范化 URL 以判重，与原实现 ExploreWorld 辅助函数一致。
 * `https://www.a.com/x/` 与 `a.com/x` 会归为同一个键。
 */
export function normalizeUrlForCompare(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`)
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase()
    const path = parsed.pathname.replace(/\/+$/, '') || ''
    return `${host}${path}${parsed.search}`
  } catch {
    return url.trim().toLowerCase()
  }
}

/**
 * 从桌面布局树中收集规范化 URL。页面、文件夹与 Dock 由调用方
 * 通过 `store.flatItems` 以扁平列表传入。
 */
export function collectExistingUrls(
  items: readonly (Pick<DesktopItem, 'url' | 'children'>)[],
): Set<string> {
  const urls = new Set<string>()
  const walk = (list: readonly (Pick<DesktopItem, 'url' | 'children'>)[]): void => {
    for (const item of list) {
      if (item.url) urls.add(normalizeUrlForCompare(item.url))
      if (item.children) walk(item.children)
    }
  }
  walk(items)
  return urls
}

/**
 * 把预设站点分为“可添加”和“已存在”。去重同时作用于桌面与当前批次；
 * 批次内部不采用后者覆盖前者，而是先出现者优先。
 */
export function partitionSites<T extends { id: string; url: string }>(
  sites: readonly T[],
  existingUrls: ReadonlySet<string>,
): { fresh: T[]; duplicates: T[] } {
  const seen = new Set(existingUrls)
  const fresh: T[] = []
  const duplicates: T[] = []
  for (const site of sites) {
    const key = normalizeUrlForCompare(site.url)
    if (seen.has(key)) {
      duplicates.push(site)
      continue
    }
    seen.add(key)
    fresh.push(site)
  }
  return { fresh, duplicates }
}

/** 把下一次渲染的切片上限限制在总行数内。 */
export function nextVisibleCount(current: number, total: number, increment = RENDER_INCREMENT): number {
  if (total <= 0) return 0
  return Math.min(Math.max(current, 0) + Math.max(increment, 0), total)
}

/** 取前 `count` 行，不超过源数组长度。 */
export function visibleSlice<T>(items: readonly T[], count: number): T[] {
  return items.slice(0, Math.max(0, count))
}

/** 滚动容器距底部是否在 `threshold` 像素内。 */
export function shouldLoadMore(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  threshold = SCROLL_LOAD_THRESHOLD_PX,
): boolean {
  if (clientHeight <= 0 || scrollHeight <= clientHeight) return false
  return scrollHeight - scrollTop - clientHeight < threshold
}

/** 分类名称的翻译键；未翻译时回退到后端名称。 */
export function categoryLabelKey(name: string): string {
  return `explore.cat_${name.trim().toLowerCase()}`
}

/** 主动取消请求所产生的错误为 true。 */
export function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name = (error as { name?: unknown }).name
  return name === 'AbortError' || name === 'CanceledError'
}

/** 把预设行转换为桌面链接项。`id` 由调用方提供以保证唯一。 */
export function makeSiteItem(site: ExploreSite, id: string): DesktopItem {
  return {
    id,
    type: 'link',
    title: site.title,
    url: site.url,
    ...(site.icon ? { icon: site.icon } : {}),
  }
}

interface MakeCategoryFolderOptions {
  category: PresetCategory
  sites: readonly PresetSite[]
  existingUrls: ReadonlySet<string>
  /** 已翻译的显示名，用作文件夹标题。 */
  displayName: string
  folderId: string
  childId: (site: PresetSite, index: number) => string
}

/**
 * 构建一个文件夹，包含某分类中所有非重复站点。
 * 桌面上已有的站点会被跳过，而不是创建第二份；`skipped` 会报告给调用方。
 */
export function makeCategoryFolder(options: MakeCategoryFolderOptions): {
  folder: DesktopItem
  skipped: number
} {
  const { category, sites, existingUrls, displayName, folderId, childId } = options
  const { fresh, duplicates } = partitionSites(sites, existingUrls)
  return {
    folder: {
      id: folderId,
      type: 'folder',
      title: `${category.icon} ${displayName}`.trim(),
      children: fresh.map((site, index) => makeSiteItem(site, childId(site, index))),
    },
    skipped: duplicates.length,
  }
}

/** 防止静默超出 API 强制的布局上限。 */
export function exceedsItemLimit(currentCount: number, incomingCount: number, maxItems: number): boolean {
  return currentCount + Math.max(0, incomingCount) > maxItems
}
