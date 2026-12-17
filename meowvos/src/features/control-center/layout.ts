import {
  CONTROL_SPANS,
  MIN_PAGE_BRIGHTNESS,
  type ControlCenterItem,
  type ControlCenterLayout,
  type ControlPosition,
  type ControlSize,
} from '@/domain/controlCenter';
import { isDesktopPosition } from '@/domain/desktop';
import {
  canDropInSlot,
  createGridPlacement,
  positionAtCell,
  type GridSlot,
} from '@/shared/grid/placement';
import { resolveReflow } from '@/shared/grid/reflow';
import { getControlDefinition } from './registry';

export const CONTROL_COLUMNS = 4;
export const CONTROL_GAP = 10;
const defaultPins = ['network', 'battery'];

export function controlItem(
  controlId: string,
  size: ControlSize,
  col = 0,
  row = 0,
): ControlCenterItem {
  return { id: `control-${controlId}`, controlId, size, position: { col, row } };
}

function defaultItems() {
  return [
    controlItem('network', '2x1', 0, 0),
    controlItem('battery', '2x1', 2, 0),
    controlItem('appearance', '4x1', 0, 1),
    controlItem('stage-manager', '1x1', 0, 2),
    controlItem('lock-screen', '1x1', 1, 2),
    controlItem('wake-lock', '1x1', 2, 2),
    controlItem('fullscreen', '1x1', 3, 2),
    controlItem('brightness', '4x1', 0, 3),
    controlItem('sound', '4x1', 0, 4),
    controlItem('now-playing', '2x2', 0, 5),
    controlItem('dock-auto-hide', '2x1', 2, 5),
    controlItem('dynamic-wallpaper', '2x1', 2, 6),
  ];
}

function hasOldDefaultPlayback(items: readonly Partial<ControlCenterItem>[]): boolean {
  const defaults = defaultItems();
  return (
    items.length === defaults.length &&
    defaults.every((expected, index) => {
      const saved = items[index];
      const controlId =
        expected.controlId === 'now-playing' ? 'music-playback' : expected.controlId;
      return (
        saved?.id === `control-${controlId}` &&
        saved.controlId === controlId &&
        saved.size === expected.size &&
        saved.position?.col === expected.position.col &&
        saved.position.row === expected.position.row
      );
    })
  );
}

function previousDefaultItems() {
  return [
    controlItem('network', '2x1', 0, 0),
    controlItem('battery', '2x1', 2, 0),
    controlItem('appearance', '4x1', 0, 1),
    controlItem('stage-manager', '1x1', 0, 2),
    controlItem('dynamic-wallpaper', '1x1', 1, 2),
    controlItem('wake-lock', '1x1', 2, 2),
    controlItem('fullscreen', '1x1', 3, 2),
    controlItem('lock-screen', '2x1', 1, 3),
  ];
}

/** 未改动的旧默认布局（含更早带设置入口和 4×2 外观卡片的版本）升级到新默认。 */
function isPreviousDefault(items: readonly Partial<ControlCenterItem>[]): boolean {
  const saved = items.filter((item) => item?.controlId !== 'settings');
  const previous = previousDefaultItems();
  if (saved.length !== previous.length) return false;
  const legacyAppearance = saved.some(
    (item) => item?.controlId === 'appearance' && item.size === '4x2',
  );
  return previous.every((expected, index) => {
    const item = saved[index];
    return (
      item?.controlId === expected.controlId &&
      item.size ===
        (legacyAppearance && expected.controlId === 'appearance' ? '4x2' : expected.size) &&
      item.position?.col ===
        (legacyAppearance && expected.controlId === 'lock-screen' ? 2 : expected.position.col) &&
      item.position.row ===
        expected.position.row + (legacyAppearance && expected.position.row >= 2 ? 1 : 0)
    );
  });
}

export function controlSlots(items: readonly ControlCenterItem[]) {
  return new Map(items.map((item) => [item.id, { ...item.position, ...CONTROL_SPANS[item.size] }]));
}

export function controlRows(items: readonly ControlCenterItem[]) {
  return items.reduce(
    (rows, item) => Math.max(rows, item.position.row + CONTROL_SPANS[item.size].rows),
    0,
  );
}

export function planControlPlacement(
  items: readonly ControlCenterItem[],
  item: ControlCenterItem,
  position?: ControlPosition,
): ControlCenterItem[] | undefined {
  const slots = controlSlots(items);
  const original = slots.get(item.id);
  const span = CONTROL_SPANS[item.size];
  if (original?.cols !== span.cols || original.rows !== span.rows) {
    slots.delete(item.id);
    const placement = createGridPlacement(CONTROL_COLUMNS);
    for (const slot of slots.values()) placement.reserve(slot, slot);
    const start = original && { ...original, ...span };
    slots.set(
      item.id,
      start && canDropInSlot(start, CONTROL_COLUMNS, slots)
        ? start
        : { ...positionAtCell(placement.place(span), CONTROL_COLUMNS), ...span },
    );
  }
  const plan = resolveReflow({
    slots,
    sourceId: item.id,
    position: position ?? slots.get(item.id)!,
    columns: CONTROL_COLUMNS,
  });
  if (!plan.valid) return;
  const next = original
    ? items.map((entry) => (entry.id === item.id ? item : entry))
    : [...items, item];
  return next.map((entry) => {
    const { col, row } = plan.slots.get(entry.id)!;
    return col === entry.position.col && row === entry.position.row
      ? entry
      : { ...entry, position: { col, row } };
  });
}

export function restoreControlLayout(value: unknown): ControlCenterLayout {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1)
    return { version: 1, items: defaultItems(), menuBar: [...defaultPins] };

  const menuBar =
    'menuBar' in value && Array.isArray(value.menuBar)
      ? [
          ...new Set(
            value.menuBar.filter(
              (id): id is string =>
                typeof id === 'string' && !!getControlDefinition(id)?.supportsMenuBar,
            ),
          ),
        ]
      : [...defaultPins];

  if (!('items' in value) || !Array.isArray(value.items))
    return { version: 1, items: defaultItems(), menuBar };

  // 仅对未改动的旧默认布局升级，保留用户自定义的排列和尺寸。
  const mediaLayoutExplicit = 'mediaLayoutExplicit' in value && value.mediaLayoutExplicit === true;
  if (!mediaLayoutExplicit && isPreviousDefault(value.items as Partial<ControlCenterItem>[]))
    return { version: 1, items: defaultItems(), menuBar };

  const upgradeDefaultPlayback = !mediaLayoutExplicit && hasOldDefaultPlayback(value.items);
  const placed = new Map<string, GridSlot>();
  const placement = createGridPlacement(CONTROL_COLUMNS);
  const seen = new Set<string>();
  const items: ControlCenterItem[] = [];
  // 先保留有效控件的位置，再就近安放旧尺寸控件。
  const pending: { item: ControlCenterItem; position: ControlPosition }[] = [];
  for (const raw of value.items) {
    if (!raw || typeof raw.controlId !== 'string' || seen.has(raw.controlId)) continue;
    const definition = getControlDefinition(
      upgradeDefaultPlayback && raw.controlId === 'music-playback' ? 'now-playing' : raw.controlId,
    );
    if (!definition) continue;
    const size = definition.sizes.includes(raw.size)
      ? (raw.size as ControlSize)
      : definition.defaultSize;
    const item = controlItem(definition.id, size);
    seen.add(definition.id);
    const span = CONTROL_SPANS[size];
    if (isDesktopPosition(raw.position)) {
      if (raw.size !== size) {
        pending.push({ item, position: raw.position });
        items.push(item);
        continue;
      }
      const slot = { col: raw.position.col, row: raw.position.row, ...span };
      if (canDropInSlot(slot, CONTROL_COLUMNS, placed)) {
        placed.set(item.id, slot);
        placement.reserve(slot, span);
      }
    }
    items.push(item);
  }

  for (const { item, position } of pending) {
    const span = CONTROL_SPANS[item.size];
    const next = placement.reserveNearest(position, span);
    if (next) placed.set(item.id, { ...next, ...span });
  }
  return {
    version: 1,
    menuBar,
    items: items.map((item) => {
      const position =
        placed.get(item.id) ??
        positionAtCell(placement.place(CONTROL_SPANS[item.size]), CONTROL_COLUMNS);
      return { ...item, position: { col: position.col, row: position.row } };
    }),
    ...(mediaLayoutExplicit ? { mediaLayoutExplicit: true as const } : {}),
    ...('brightness' in value &&
    typeof value.brightness === 'number' &&
    Number.isInteger(value.brightness) &&
    value.brightness >= MIN_PAGE_BRIGHTNESS &&
    value.brightness < 100 &&
    seen.has('brightness')
      ? { brightness: value.brightness }
      : {}),
  };
}
