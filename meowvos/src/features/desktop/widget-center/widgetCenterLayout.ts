import {
  DESKTOP_LIMITS,
  isDesktopPosition,
  WIDGET_SIZE_MAP,
  type DesktopItem,
  type DesktopPosition,
  type WidgetSize,
} from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import {
  createDefaultConfig,
  getWidgetDefinition,
  normalizeWidgetConfig,
  normalizeWidgetSize,
  supportsSize,
} from '@/features/widgets';
import {
  canDropInSlot,
  createGridPlacement,
  isSlotWithinBounds,
  itemSpan,
  positionAtCell,
  resolvePageSlots,
  restoreWidgetSlots,
  type GridMetrics,
  type GridSlot,
} from '../engine/gridMetrics';
import { resolveReflow } from '../engine/reflowEngine';

export const CENTER_COLUMNS = 4;
export const CENTER_EDGE = 16;
export const isCenterWidgetId = (id: string) => id.startsWith('widget-center-');

export type CenterWidget = DesktopItem & {
  type: 'widget';
  widgetType: WidgetType;
  widgetSize: WidgetSize;
};

export function centerGridMetrics(desktop: GridMetrics, availableWidth: number): GridMetrics {
  const gap = Math.min(12, availableWidth / 8);
  const columnWidth = Math.min(desktop.columnWidth, (availableWidth - gap * 3) / CENTER_COLUMNS);
  return {
    gap,
    columnWidth,
    rowHeight: (desktop.rowHeight * columnWidth) / desktop.columnWidth,
    sideInset: 0,
  };
}

export function createCenterWidget(
  id: string,
  type: WidgetType,
  size: WidgetSize,
  config?: WidgetConfig,
): CenterWidget {
  const input = config?.widgetType === type ? config : createDefaultConfig(type);
  return {
    id,
    type: 'widget',
    title: type.charAt(0).toUpperCase() + type.slice(1),
    widgetType: type,
    widgetSize: size,
    widgetConfig: input && normalizeWidgetConfig(input, size),
  };
}

function firstFreeSlot(slots: ReadonlyMap<string, GridSlot>, widget: CenterWidget): GridSlot {
  const placement = createGridPlacement(CENTER_COLUMNS);
  for (const slot of slots.values()) placement.reserve(slot, slot);
  const span = itemSpan(widget);
  return { ...positionAtCell(placement.place(span), CENTER_COLUMNS), ...span };
}

export function centerSlots(items: readonly CenterWidget[]) {
  return resolvePageSlots(items, CENTER_COLUMNS);
}

/** Seed a new or resized widget in open space before asking the shared engine to move it. */
export function planCenterPlacement(
  original: ReadonlyMap<string, GridSlot>,
  widget: CenterWidget,
  desired?: DesktopPosition,
) {
  const originalSlot = original.get(widget.id);
  const span = WIDGET_SIZE_MAP[widget.widgetSize];
  const slots = new Map(original);
  if (originalSlot?.cols !== span.cols || originalSlot.rows !== span.rows) {
    slots.delete(widget.id);
    const atOldPosition = originalSlot && { ...originalSlot, ...span };
    const source =
      atOldPosition && canDropInSlot(atOldPosition, CENTER_COLUMNS, slots)
        ? atOldPosition
        : firstFreeSlot(slots, widget);
    slots.set(widget.id, source);
  }
  const source = slots.get(widget.id)!;
  const target = desired ?? source;
  return resolveReflow({ slots, sourceId: widget.id, position: target, columns: CENTER_COLUMNS });
}

export function applyCenterSlots(
  items: readonly CenterWidget[],
  slots: ReadonlyMap<string, GridSlot>,
): CenterWidget[] {
  return items.map((item) => {
    const slot = slots.get(item.id);
    if (!slot || (slot.col === item.position?.col && slot.row === item.position.row)) return item;
    return { ...item, position: { col: slot.col, row: slot.row } };
  });
}

interface CenterWidgetSpec {
  type: WidgetType;
  size: WidgetSize;
  config?: WidgetConfig;
}

function buildCenterWidgets(widgets: readonly CenterWidgetSpec[]): CenterWidget[] {
  const items = widgets.flatMap(({ type, size, config }) =>
    supportsSize(type, size)
      ? [createCenterWidget(`widget-center-default-${type}`, type, size, config)]
      : [],
  );
  return applyCenterSlots(items, centerSlots(items));
}

const PREVIOUS_DEFAULT_WIDGETS: readonly CenterWidgetSpec[] = [
  { type: 'calendar', size: 'medium', config: { widgetType: 'calendar', variant: 'date' } },
  { type: 'clock', size: 'medium' },
  { type: 'weather', size: 'large' },
];

const DEFAULT_WIDGETS: readonly CenterWidgetSpec[] = [
  { type: 'weiboHot', size: 'large' },
  { type: 'calendar', size: 'medium', config: { widgetType: 'calendar', variant: 'month' } },
  { type: 'clock', size: 'small' },
  { type: 'calculator', size: 'small' },
  { type: 'music', size: 'medium', config: { widgetType: 'music', variant: 'daily' } },
  { type: 'radio', size: 'medium' },
];

function defaultWidgets(): CenterWidget[] {
  return buildCenterWidgets(DEFAULT_WIDGETS);
}

function isPreviousDefaultWidgets(items: readonly CenterWidget[]): boolean {
  const previous = buildCenterWidgets(PREVIOUS_DEFAULT_WIDGETS);
  return (
    items.length === previous.length &&
    previous.every((expected, index) => {
      const item = items[index];
      return (
        item?.id === expected.id &&
        item.widgetType === expected.widgetType &&
        item.widgetSize === expected.widgetSize &&
        JSON.stringify(item.widgetConfig) === JSON.stringify(expected.widgetConfig) &&
        item.position?.col === expected.position?.col &&
        item.position?.row === expected.position?.row
      );
    })
  );
}

export function restoreCenterWidgets(value: unknown) {
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('items' in value) ||
    !Array.isArray(value.items)
  )
    return { items: defaultWidgets(), migrated: false };

  const ids = new Set<string>();
  const migrated = new Set<string>();
  const items: CenterWidget[] = [];
  let configMigrated = false;
  for (const raw of value.items.slice(0, DESKTOP_LIMITS.maxItems) as Partial<CenterWidget>[]) {
    if (
      raw?.type !== 'widget' ||
      typeof raw.id !== 'string' ||
      !isCenterWidgetId(raw.id) ||
      ids.has(raw.id)
    )
      continue;
    const definition = getWidgetDefinition(raw.widgetType);
    if (!definition) continue;
    ids.add(raw.id);
    const size = normalizeWidgetSize(definition.type, raw.widgetSize);
    if (raw.widgetSize && definition.layout.legacySizes?.includes(raw.widgetSize))
      migrated.add(raw.id);
    const item = createCenterWidget(raw.id, definition.type, size, raw.widgetConfig);
    if ((raw.widgetConfig || definition.type === 'radio') && raw.widgetConfig !== item.widgetConfig)
      configMigrated = true;
    if (isDesktopPosition(raw.position)) item.position = raw.position;
    if (typeof raw.widgetOpacity === 'number' && Number.isFinite(raw.widgetOpacity)) {
      item.widgetOpacity = Math.max(0, Math.min(100, raw.widgetOpacity));
    }
    items.push(item);
  }
  if (isPreviousDefaultWidgets(items)) return { items: defaultWidgets(), migrated: true };
  const validSlots = new Map(
    [...restoreWidgetSlots(items, CENTER_COLUMNS, migrated)].filter(([, slot]) =>
      isSlotWithinBounds(slot, CENTER_COLUMNS),
    ),
  );
  return {
    items: applyCenterSlots(
      items.filter(({ id }) => validSlots.has(id)),
      validSlots,
    ),
    migrated: migrated.size > 0 || configMigrated,
  };
}
