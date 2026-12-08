import { defineStore } from 'pinia';
import { computed, shallowRef } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  DESKTOP_LIMITS,
  WIDGET_SIZE_MAP,
  type DesktopPosition,
  type WidgetSize,
} from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import { normalizeWidgetConfig, supportsSize, type WidgetHost } from '@/features/widgets';
import {
  applyCenterSlots,
  CENTER_COLUMNS,
  centerSlots,
  createCenterWidget,
  planCenterPlacement,
  restoreCenterWidgets,
  type CenterWidget,
} from './widgetCenterLayout';

const STORAGE_KEY = 'widget-center-layout';

export const useWidgetCenterStore = defineStore('widget-center', () => {
  const items = shallowRef<CenterWidget[]>([]);
  const persistError = shallowRef<unknown>(null);
  const slots = computed(() => centerSlots(items.value));
  let scope: { storage: ScopedStorage; saved: CenterWidget[]; queue: Promise<void> } | undefined;
  let history: CenterWidget[][] = [];
  let noteWrite: object | undefined;

  function restoreStorage(storage: ScopedStorage | null, value: unknown) {
    items.value = storage || value !== null ? restoreCenterWidgets(value) : [];
    scope = storage ? { storage, saved: items.value, queue: Promise.resolve() } : undefined;
    history = [];
    noteWrite = undefined;
    persistError.value = null;
  }

  function flush(): Promise<void> {
    const target = scope;
    if (!target) return Promise.resolve();
    const next = items.value;
    const write = target.queue.then(async () => {
      if (target.saved === next) return;
      await target.storage.setJson(STORAGE_KEY, { version: 1, items: next });
      target.saved = next;
      if (scope === target) persistError.value = null;
    });
    target.queue = write.catch((error: unknown) => {
      if (scope === target) persistError.value = error;
    });
    return write;
  }

  function commit(next: CenterWidget[], snapshot = true) {
    if (noteWrite) return false;
    if (snapshot) history = [...history, items.value].slice(-DESKTOP_LIMITS.maxSnapshots);
    items.value = next;
    void flush().catch(() => {});
    return true;
  }

  function findItem(id: string) {
    return items.value.find((item) => item.id === id);
  }

  function addWidget(
    type: WidgetType,
    size: WidgetSize,
    config?: WidgetConfig,
    position?: DesktopPosition,
  ) {
    if (!supportsSize(type, size) || !canAddWidget()) return;
    const suffix =
      globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const widget = createCenterWidget(`widget-center-${suffix}`, type, size, config);
    const plan = planCenterPlacement(slots.value, widget, position);
    if (!plan.valid) return;
    if (commit(applyCenterSlots([...items.value, widget], plan.slots))) return widget.id;
  }

  function canAddWidget() {
    return !noteWrite && items.value.length < DESKTOP_LIMITS.maxItems;
  }

  function removeWidget(id: string, snapshot = true) {
    if (findItem(id))
      commit(
        items.value.filter((item) => item.id !== id),
        snapshot,
      );
  }

  function moveWidget(id: string, position: DesktopPosition) {
    const widget = findItem(id);
    if (!widget) return false;
    const plan = planCenterPlacement(slots.value, widget, position);
    if (!plan.valid || !plan.movedIds.length) return false;
    return commit(applyCenterSlots(items.value, plan.slots));
  }

  function resizeWidget(id: string, size: WidgetSize) {
    const widget = findItem(id);
    const current = slots.value.get(id);
    if (!widget || !current || size === widget.widgetSize || !supportsSize(widget.widgetType, size))
      return false;
    const resized = { ...widget, widgetSize: size };
    const column = Math.min(current.col, CENTER_COLUMNS - WIDGET_SIZE_MAP[size].cols);
    const plan = planCenterPlacement(slots.value, resized, { col: column, row: current.row });
    if (!plan.valid) return false;
    return commit(
      applyCenterSlots(
        items.value.map((item) => (item === widget ? resized : item)),
        plan.slots,
      ),
    );
  }

  function updateConfig(id: string, config: WidgetConfig, snapshot = true) {
    const widget = findItem(id);
    if (widget?.widgetType !== config.widgetType) return false;
    return commit(
      items.value.map((item) =>
        item === widget ? { ...widget, widgetConfig: normalizeWidgetConfig(config) } : item,
      ),
      snapshot,
    );
  }

  function rollback() {
    if (noteWrite) return false;
    const previous = history.pop();
    if (previous) commit(previous, false);
    return Boolean(previous);
  }

  // A newly created note is discarded by the notes store if placement fails.
  // Roll back the whole reflow along with the note reference if the layout cannot be saved.
  async function persistNotePlacement(place: () => boolean) {
    if (noteWrite) return false;
    const previous = items.value;
    const previousHistory = history;
    if (!place()) return false;
    const transaction = {};
    noteWrite = transaction;
    try {
      await flush();
      return true;
    } catch (error) {
      if (noteWrite === transaction) {
        items.value = previous;
        history = previousHistory;
      }
      throw error;
    } finally {
      if (noteWrite === transaction) noteWrite = undefined;
    }
  }

  const host: WidgetHost = { canAddWidget, addWidget, updateConfig };
  return {
    items,
    slots,
    persistError,
    host,
    restoreStorage,
    flush,
    findItem,
    addWidget,
    removeWidget,
    moveWidget,
    resizeWidget,
    updateConfig,
    rollback,
    persistNotePlacement,
  };
});

export function readWidgetCenterStorage(storage: ScopedStorage): Promise<unknown> {
  return storage.getJson(STORAGE_KEY);
}
