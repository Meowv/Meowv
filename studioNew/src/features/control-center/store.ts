import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  CONTROL_SPANS,
  type ControlCenterItem,
  type ControlCenterLayout,
  type ControlPosition,
  type ControlSize,
} from '@/domain/controlCenter';
import { CONTROL_COLUMNS, controlItem, planControlPlacement, restoreControlLayout } from './layout';
import { getControlDefinition } from './registry';

const STORAGE_KEY = 'control-center-layout';

export function readControlCenterStorage(storage: ScopedStorage): Promise<unknown> {
  return storage.getJson(STORAGE_KEY);
}

export const useControlCenterStore = defineStore('control-center', () => {
  const layout = shallowRef(restoreControlLayout(undefined));
  const items = computed(() => layout.value.items);
  const menuBar = computed(() => layout.value.menuBar);
  const persistError = ref(false);
  const canUndo = ref(false);
  let history: ControlCenterLayout[] = [];
  let scope:
    { storage: ScopedStorage; saved: ControlCenterLayout; queue: Promise<void> } | undefined;

  function restoreStorage(storage: ScopedStorage | null, value: unknown) {
    layout.value = restoreControlLayout(value);
    scope = storage ? { storage, saved: layout.value, queue: Promise.resolve() } : undefined;
    history = [];
    canUndo.value = false;
    persistError.value = false;
  }

  function flush(): Promise<void> {
    const target = scope;
    if (!target) return Promise.resolve();
    const next = layout.value;
    const write = target.queue.then(async () => {
      if (target.saved !== next) {
        await target.storage.setJson(STORAGE_KEY, next);
        target.saved = next;
      }
      if (scope === target) persistError.value = false;
    });
    target.queue = write.catch(() => {
      if (scope === target) persistError.value = true;
    });
    return write;
  }

  function commit(next: ControlCenterLayout, snapshot = true) {
    if (snapshot) history = [...history, layout.value].slice(-20);
    canUndo.value = history.length > 0;
    layout.value = next;
    void flush().catch(() => {});
  }

  function commitItems(next: ControlCenterItem[]) {
    if (next.length === items.value.length && next.every((item, i) => item === items.value[i]))
      return;
    commit({ ...layout.value, items: next });
  }

  function add(id: string, size: ControlSize, position?: ControlPosition) {
    if (
      !getControlDefinition(id)?.sizes.includes(size) ||
      items.value.some((item) => item.controlId === id)
    )
      return;
    const next = planControlPlacement(items.value, controlItem(id, size), position);
    if (next) commitItems(next);
  }

  function move(id: string, position: ControlPosition) {
    const item = items.value.find((entry) => entry.id === id);
    const next = item && planControlPlacement(items.value, item, position);
    if (next) commitItems(next);
  }

  function resize(id: string, size: ControlSize) {
    const item = items.value.find((entry) => entry.id === id);
    if (!item || item.size === size || !getControlDefinition(item.controlId)?.sizes.includes(size))
      return;
    const { col, row } = item.position;
    const next = planControlPlacement(
      items.value,
      { ...item, size },
      {
        col: Math.min(col, CONTROL_COLUMNS - CONTROL_SPANS[size].cols),
        row,
      },
    );
    if (next) commitItems(next);
  }

  function remove(id: string) {
    commitItems(items.value.filter((item) => item.id !== id));
  }

  function pin(id: string, before?: string) {
    if (!getControlDefinition(id)?.supportsMenuBar || id === before) return;
    const pins = menuBar.value.filter((pin) => pin !== id);
    const index = before === undefined ? -1 : pins.indexOf(before);
    pins.splice(index < 0 ? pins.length : index, 0, id);
    if (pins.length === menuBar.value.length && pins.every((pin, i) => pin === menuBar.value[i]))
      return;
    commit({ ...layout.value, menuBar: pins });
  }

  function unpin(id: string) {
    if (menuBar.value.includes(id))
      commit({ ...layout.value, menuBar: menuBar.value.filter((pin) => pin !== id) });
  }

  function reset() {
    commit(restoreControlLayout(undefined));
  }

  function undo() {
    const previous = history.pop();
    if (previous) commit(previous, false);
  }

  return {
    items,
    menuBar,
    persistError,
    canUndo,
    restoreStorage,
    flush,
    add,
    move,
    resize,
    remove,
    pin,
    unpin,
    reset,
    undo,
  };
});
