import type { DesktopItem, DesktopLayout, DesktopPosition } from '@/domain/desktop';
import { itemSpan, resolvePageSlots, withPosition } from './gridMetrics';
import { ensurePageCount } from './layoutEngine';
import { resolveReflow, validatePageSlots, type ReflowResult } from './reflowEngine';

export interface PageReflow {
  layout: DesktopLayout;
  pageIndex: number;
  columns: number;
  result: ReflowResult;
  /** 目标格子；跨页计划提交时用它做原子落位。 */
  position?: DesktopPosition;
}

export function planPageReflow(
  layout: DesktopLayout,
  pageIndex: number,
  id: string,
  position: DesktopPosition,
  columns: number,
  slots = resolvePageSlots(layout.pages[pageIndex] ?? [], columns),
): PageReflow {
  return {
    layout,
    pageIndex,
    columns,
    result: resolveReflow({ slots, sourceId: id, position, columns }),
    position,
  };
}

export function planPageReorder(
  layout: DesktopLayout,
  pageIndex: number,
  sourceId: string,
  targetId: string,
  columns: number,
): PageReflow | undefined {
  const page = layout.pages[pageIndex];
  if (!page) return undefined;
  const slots = resolvePageSlots(page, columns);
  const position = slots.get(targetId);
  return position
    ? planPageReflow(layout, pageIndex, sourceId, position, columns, slots)
    : undefined;
}

export function planPageInsertion(
  layout: DesktopLayout,
  item: DesktopItem,
  pageIndex: number,
  position: DesktopPosition,
  columns: number,
): PageReflow {
  const pages = ensurePageCount(layout.pages, pageIndex);
  pages[pageIndex] = [...pages[pageIndex]!, item];
  const plan = planPageReflow({ pages }, pageIndex, item.id, position, columns);
  if (plan.result.valid && !plan.result.movedIds.length) {
    // 即使自动分配的位置正好命中，也要将插入作为一次布局变动。
    plan.result.movedIds = [item.id];
  }
  return plan;
}

/** 去掉手动位置；跨页移动后由目标页统一重新落位。 */
function stripPosition(item: DesktopItem): DesktopItem {
  if (!item.position) return item;
  const { position: _position, ...rest } = item;
  return rest;
}

/**
 * 跨页落位计划。
 *
 * 现有 `planPageReflow` 要求源项已在目标页的槽位里，跨页时不成立：
 * 这里先在纯布局层把源项从源页摘出、追加到目标页，再按同一套让位规则求解。
 * 返回的 `layout` 已经是「源页已移除 + 目标页已落位」的临时布局，
 * 因此可以直接喂给预览，但**不能**传给 `applyReflow`（其 identity 校验会拒绝）。
 */
export function planCrossPagePlacement(
  layout: DesktopLayout,
  item: DesktopItem,
  sourcePageIndex: number,
  targetPageIndex: number,
  position: DesktopPosition,
  columns: number,
): PageReflow | undefined {
  if (sourcePageIndex === targetPageIndex) return undefined;
  const sourcePage = layout.pages[sourcePageIndex];
  if (!sourcePage?.some((entry) => entry.id === item.id)) return undefined;

  const pages = [...layout.pages];
  // 虚拟尾页还没有对应的 layout 页：补空页后仍可落点，提交时由 store 建页。
  while (pages.length <= targetPageIndex) pages.push([]);
  pages[sourcePageIndex] = sourcePage.filter((entry) => entry.id !== item.id);
  const merged = [...(pages[targetPageIndex] ?? []), stripPosition(item)];
  const slots = resolvePageSlots(merged, columns);
  const result = resolveReflow({ slots, sourceId: item.id, position, columns });
  if (!result.valid) return undefined;

  pages[targetPageIndex] = merged.map((entry) => {
    const slot = result.slots.get(entry.id);
    return slot ? withPosition(entry, slot) : entry;
  });
  return { layout: { pages }, pageIndex: targetPageIndex, columns, result, position };
}

export function applyPageSlots({ layout, pageIndex, columns, result }: PageReflow): DesktopLayout {
  const page = layout.pages[pageIndex];
  if (
    !page ||
    !result.valid ||
    !result.movedIds.length ||
    result.slots.size !== page.length ||
    !validatePageSlots(result.slots, columns)
  )
    return layout;

  const nextPage = [];
  for (const item of page) {
    const slot = result.slots.get(item.id);
    const span = itemSpan(item);
    if (!slot || span.cols !== slot.cols || span.rows !== slot.rows) return layout;
    // 固定仍由自动布局分配的格子，避免放下时有项目自动补入刚空出的格子。
    nextPage.push(withPosition(item, slot));
  }
  const pages = [...layout.pages];
  pages[pageIndex] = nextPage;
  return { pages };
}
