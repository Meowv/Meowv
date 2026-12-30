import {
  isDesktopPosition,
  WIDGET_SIZE_MAP,
  type DesktopItem,
  type DesktopPosition,
  type WidgetSize,
} from '@/domain/desktop';

import {
  createGridPlacement,
  positionAtCell,
  samePosition,
  type GridSlot,
} from '@/shared/grid/placement';
export {
  canDropInSlot,
  createGridPlacement,
  getSlotCollisions,
  isSlotWithinBounds,
  positionAtCell,
  samePosition,
  slotsOverlap,
  type GridSlot,
} from '@/shared/grid/placement';

export interface GridMetrics {
  columnWidth: number;
  rowHeight: number;
  gap: number;
  sideInset: number;
}

/** 桌面列宽随视口展开，行高保留原有节奏。窄屏继续使用方格。 */
export function getDesktopGridMetrics(width: number, height: number): GridMetrics {
  if (width < 768) {
    const cellSize = width >= 540 ? 64 : Math.max(56, (width - 68) / 4);
    return {
      columnWidth: cellSize,
      rowHeight: cellSize,
      gap: width >= 540 ? 28 : 12,
      sideInset: 16,
    };
  }

  const compact = width < 1280 || height <= 820;
  const rowHeight = compact ? (width < 1024 ? 72 : 76) : 80;
  const gap = compact ? (width < 1024 ? 28 : 32) : 44;
  const sideInset = 48; // 给两侧翻页按钮留出点击区域。
  const columns = getGridColumns(width);
  const columnWidth = (width - sideInset * 2 - (columns - 1) * gap) / columns;
  return { columnWidth, rowHeight, gap, sideInset };
}

export function getWidgetPixelSize(size: WidgetSize, { columnWidth, rowHeight, gap }: GridMetrics) {
  const { cols, rows } = WIDGET_SIZE_MAP[size];
  return {
    width: cols * columnWidth + (cols - 1) * gap,
    height: rows * rowHeight + (rows - 1) * gap,
  };
}

/** 来自 `index.css` 的断点表（`docs/baseline/tokens.md` §2）。 */
const COLUMN_BREAKPOINTS: ReadonlyArray<{ minWidth: number; columns: number }> = [
  { minWidth: 1536, columns: 12 },
  { minWidth: 1280, columns: 10 },
  { minWidth: 1024, columns: 8 },
  { minWidth: 640, columns: 6 },
  { minWidth: 0, columns: 4 },
];

/** 给定视口宽度的网格列数；与 CSS 媒体查询完全一致。 */
export function getGridColumns(width: number): number {
  for (const breakpoint of COLUMN_BREAKPOINTS) {
    if (width >= breakpoint.minWidth) return breakpoint.columns;
  }
  return 4;
}

/**
 * 实际渲染的页面：存储的页面，加上末页有内容时虚拟出来的空白尾页。
 * 这是原实现类似 iOS 的行为，始终留有可放置的位置；该虚拟页不得持久化
 * （存储空页会在刷新后显示为重复的空白页）。
 */
export function withVirtualTrailingPage(pages: DesktopItem[][]): DesktopItem[][] {
  const last = pages[pages.length - 1];
  if (last && last.length > 0) return [...pages, []];
  return pages;
}

/** 桌面网格的实际跨度，和磁贴外框保持一致。 */
export function itemSpan(item: DesktopItem): { cols: number; rows: number } {
  if (item.type === 'widget')
    return WIDGET_SIZE_MAP[item.widgetSize ?? 'medium'] ?? WIDGET_SIZE_MAP.medium;
  if (item.type === 'folder' && item.widgetSize && WIDGET_SIZE_MAP[item.widgetSize])
    return WIDGET_SIZE_MAP[item.widgetSize];
  return { cols: 1, rows: 1 };
}

/** 保留能放下的手动位置，旧布局和窄屏上放不下的项按原顺序落位。 */
export function resolvePageSlots(
  items: readonly DesktopItem[],
  columns: number,
): Map<string, GridSlot> {
  const placement = createGridPlacement(columns);
  const slots = new Map<string, GridSlot>();
  for (const item of items) {
    const span = itemSpan(item);
    if (isDesktopPosition(item.position) && placement.reserve(item.position, span)) {
      slots.set(item.id, { ...item.position, ...span });
    }
  }
  for (const item of items) {
    if (slots.has(item.id)) continue;
    const span = itemSpan(item);
    slots.set(item.id, { ...positionAtCell(placement.place(span), columns), ...span });
  }
  return slots;
}

/** 保留其他项目的实际占位，只为扩容项目寻找邻近空位。 */
export function restoreWidgetSlots(
  items: readonly DesktopItem[],
  columns: number,
  migrated: ReadonlySet<string>,
) {
  if (!migrated.size) return resolvePageSlots(items, columns);
  const slots = resolvePageSlots(
    items.filter((item) => !migrated.has(item.id)),
    columns,
  );
  const placement = createGridPlacement(columns);
  for (const slot of slots.values()) placement.reserve(slot, slot);
  const pending = items.filter((item) => migrated.has(item.id));
  for (const item of pending) {
    const span = itemSpan(item);
    if (isDesktopPosition(item.position) && placement.reserve(item.position, span))
      slots.set(item.id, { ...item.position, ...span });
  }
  for (const item of pending) {
    if (slots.has(item.id)) continue;
    const span = itemSpan(item);
    const near = isDesktopPosition(item.position) && placement.reserveNearest(item.position, span);
    slots.set(item.id, { ...(near || positionAtCell(placement.place(span), columns)), ...span });
  }
  return slots;
}

export function withPosition(item: DesktopItem, { col, row }: DesktopPosition): DesktopItem {
  const position = { col, row };
  return !isDesktopPosition(position) || samePosition(item.position, position)
    ? item
    : { ...item, position };
}

/** 页面以顺序持久化。找出插入一格后能落到的原有空位，优先贴近右键位置。 */
export function nearestFolderInsertion(
  items: readonly DesktopItem[],
  columns: number,
  point: { col: number; row: number },
): number {
  const placement = createGridPlacement(columns);
  const candidates = items.map((item) => {
    const free = placement.nextIconCell();
    placement.place(itemSpan(item));
    return free;
  });
  candidates.push(placement.nextIconCell());

  let bestIndex = items.length;
  let bestDistance = Infinity;
  candidates.forEach((cell, index) => {
    if (placement.isOccupied(cell)) return;
    const distance = Math.hypot(
      (cell % columns) - point.col,
      Math.floor(cell / columns) - point.row,
    );
    if (distance < bestDistance) {
      bestIndex = index;
      bestDistance = distance;
    }
  });
  return bestIndex;
}
