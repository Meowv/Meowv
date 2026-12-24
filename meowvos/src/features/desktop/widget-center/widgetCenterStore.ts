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
import {
  hasCountdownTarget,
  normalizeWidgetConfig,
  supportsSize,
  type WidgetHost,
} from '@/features/widgets';
import { usePreferencesStore } from '@/features/preferences';
import {
  applyCenterSlots,
  CENTER_COLUMNS,
  centerSlots,
  createCenterWidget,
  planCenterPlacement,
  restoreCenterWidgets,
  type CenterWidget,
} from './widgetCenterLayout';

export const useWidgetCenterStore = defineStore('widget-center', () => {
  const settings = usePreferencesStore();
  const items = shallowRef<CenterWidget[]>([]);
  const persistError = shallowRef<unknown>(null);
  const slots = computed(() => centerSlots(items.value));
  let scope: { saved?: CenterWidget[]; queue: Promise<void> } | undefined;
  let history: CenterWidget[][] = [];
  let noteWrite: object | undefined;

  function restoreStorage(storage: ScopedStorage | null, _value: unknown) {
    const restored = storage ? restoreCenterWidgets(settings.readExtra('widgetCenter')) : undefined;
    items.value = restored?.items ?? [];
    scope = restored
      ? { saved: restored.migrated ? undefined : items.value, queue: Promise.resolve() }
      : undefined;
    history = [];
    noteWrite = undefined;
    persistError.value = null;
  }

  function applySyncedWidgets(storage: ScopedStorage) {
    if (!scope || scope.saved !== items.value || noteWrite) return;
    const restored = restoreCenterWidgets(settings.readExtra('widgetCenter'));
    if (JSON.stringify(restored.items) !== JSON.stringify(items.value))
      restoreStorage(storage, undefined);
  }

  function flush(): Promise<void> {
    const target = scope;
    if (!target) return Promise.resolve();
    const next = items.value;
    const write = target.queue.then(async () => {
      if (target.saved === next) return;
      if (!(await settings.writeExtra('widgetCenter', { version: 1, items: next })))
        throw new Error('widget-center');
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

  function resizeWidget(id: string, size: WidgetSize, config?: WidgetConfig, snapshot = true) {
    const widget = findItem(id);
    const current = slots.value.get(id);
    if (!widget || !current || size === widget.widgetSize || !supportsSize(widget.widgetType, size))
      return false;
    if (config && config.widgetType !== widget.widgetType) return false;
    const nextConfig = config ?? widget.widgetConfig;
    const resized = {
      ...widget,
      widgetSize: size,
      widgetConfig: nextConfig && normalizeWidgetConfig(nextConfig, size),
    };
    const column = Math.min(current.col, CENTER_COLUMNS - WIDGET_SIZE_MAP[size].cols);
    const plan = planCenterPlacement(slots.value, resized, { col: column, row: current.row });
    if (!plan.valid) return false;
    return commit(
      applyCenterSlots(
        items.value.map((item) => (item === widget ? resized : item)),
        plan.slots,
      ),
      snapshot,
    );
  }

  function updateConfig(id: string, config: WidgetConfig, snapshot = true, size?: WidgetSize) {
    const widget = findItem(id);
    if (widget?.widgetType !== config.widgetType) return false;
    if (size && size !== widget.widgetSize) return resizeWidget(id, size, config, snapshot);
    return commit(
      items.value.map((item) =>
        item === widget
          ? { ...widget, widgetConfig: normalizeWidgetConfig(config, widget.widgetSize) }
          : item,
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

  const host: WidgetHost = {
    canAddWidget,
    addWidget: (type, size, config) => Boolean(addWidget(type, size, config)),
    updateConfig,
    hasCountdown: (targetDate) => hasCountdownTarget(items.value, targetDate),
  };
  return {
    items,
    slots,
    persistError,
    host,
    restoreStorage,
    applySyncedWidgets,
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
