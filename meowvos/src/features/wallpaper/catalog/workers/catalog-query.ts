import type {
  WallpaperCategory,
  WallpaperContent,
  WallpaperDevice,
  WallpaperItem,
  WallpaperPageResult,
  WallpaperQuery,
} from '../types';

export interface CatalogItem extends WallpaperItem {
  categoryIds: number[];
}

/** 每个 bucket 内嵌全量分类，读取时需按设备与内容类型过滤。 */
export function filterCategories(
  categories: readonly WallpaperCategory[],
  device: WallpaperDevice,
  content: WallpaperContent,
): WallpaperCategory[] {
  return categories.filter(
    (category) =>
      category.deviceType === device &&
      (content === 'dynamic' || category.contentType === 'static'),
  );
}

export interface WallpaperCatalog {
  schemaVersion: 2;
  generatedAt: string;
  deviceType: WallpaperDevice;
  contentType: WallpaperContent;
  categories: WallpaperCategory[];
  items: CatalogItem[];
}

interface PreparedCatalogItem {
  item: CatalogItem;
  normalizedTitle: string;
  normalizedAuthor: string;
  normalizedTags: readonly string[];
}

export interface PreparedCatalog {
  catalog: WallpaperCatalog;
  items: readonly PreparedCatalogItem[];
  allowedCategoryIds: ReadonlyMap<number, ReadonlySet<number>>;
}

function compareItems(left: CatalogItem, right: CatalogItem): number {
  const leftDate = left.remoteCreatedAt ?? '';
  const rightDate = right.remoteCreatedAt ?? '';
  if (leftDate !== rightDate) return leftDate > rightDate ? -1 : 1;
  return right.id - left.id;
}

function buildAllowedCategoryIds(
  categories: readonly WallpaperCategory[],
): ReadonlyMap<number, ReadonlySet<number>> {
  const childrenByParent = new Map<number, number[]>();
  for (const category of categories) {
    if (category.parentId === null) continue;
    const children = childrenByParent.get(category.parentId) ?? [];
    children.push(category.id);
    childrenByParent.set(category.parentId, children);
  }

  const allowedByCategory = new Map<number, ReadonlySet<number>>();
  for (const category of categories) {
    const allowed = new Set<number>();
    const pending = [category.id];
    while (pending.length) {
      const id = pending.pop();
      if (id === undefined || allowed.has(id)) continue;
      allowed.add(id);
      pending.push(...(childrenByParent.get(id) ?? []));
    }
    allowedByCategory.set(category.id, allowed);
  }
  return allowedByCategory;
}

export function prepareCatalog(catalog: WallpaperCatalog): PreparedCatalog {
  const items = catalog.items
    .map((item) => ({
      item,
      normalizedTitle: (item.title ?? '').toLocaleLowerCase(),
      normalizedAuthor: (item.author ?? '').toLocaleLowerCase(),
      normalizedTags: (item.tags ?? []).map((tag) => tag.toLocaleLowerCase()),
    }))
    .sort((left, right) => compareItems(left.item, right.item));

  return {
    catalog,
    items,
    allowedCategoryIds: buildAllowedCategoryIds(catalog.categories),
  };
}

function itemMatchesKeyword(item: PreparedCatalogItem, keyword: string): boolean {
  if (item.normalizedTitle.includes(keyword)) return true;
  if (item.normalizedAuthor.includes(keyword)) return true;
  return item.normalizedTags.some((tag) => tag.includes(keyword));
}

function itemMatchesCategory(item: CatalogItem, allowedCategoryIds: ReadonlySet<number>): boolean {
  return item.categoryIds.some((id) => allowedCategoryIds.has(id));
}

function cursorStartIndex(
  items: readonly PreparedCatalogItem[],
  cursor: WallpaperQuery['cursor'],
): number {
  if (!cursor || cursor.id === null) return 0;
  const date = cursor.remoteCreatedAt ?? '';
  const id = cursor.id;
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const item = items[middle]!.item;
    const itemDate = item.remoteCreatedAt ?? '';
    if (itemDate < date || (itemDate === date && item.id < id)) high = middle;
    else low = middle + 1;
  }
  return low;
}

export function publicItem(item: CatalogItem): WallpaperItem {
  const { categoryIds, ...result } = item;
  void categoryIds;
  return result;
}

export function queryPreparedCatalogs(
  prepared: PreparedCatalog,
  query: WallpaperQuery,
): WallpaperPageResult {
  const pageSize = Math.max(1, Math.min(100, query.pageSize));
  const keyword = query.keyword?.trim().toLocaleLowerCase() ?? '';
  const allowed =
    query.categoryId === null ? null : prepared.allowedCategoryIds.get(query.categoryId);
  const visible: CatalogItem[] = [];
  if (allowed === undefined) return { items: [], nextCursor: null, hasMore: false };
  for (
    let index = cursorStartIndex(prepared.items, query.cursor);
    index < prepared.items.length;
    index++
  ) {
    const entry = prepared.items[index]!;
    if (entry.item.deviceType !== query.device || entry.item.contentType !== query.content)
      continue;
    if (allowed && !itemMatchesCategory(entry.item, allowed)) continue;
    if (keyword && !itemMatchesKeyword(entry, keyword)) continue;
    visible.push(entry.item);
    if (visible.length > pageSize) break;
  }
  const hasMore = visible.length > pageSize;
  const last = visible[pageSize - 1];
  return {
    items: visible.slice(0, pageSize).map(publicItem),
    hasMore,
    nextCursor: hasMore && last ? { remoteCreatedAt: last.remoteCreatedAt, id: last.id } : null,
  };
}
