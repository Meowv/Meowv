import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { usePreferencesStore } from '@/features/preferences';
import {
  CONTROL_SPANS,
  MIN_PAGE_BRIGHTNESS,
  type ControlCenterItem,
  type ControlCenterLayout,
  type ControlPosition,
  type ControlSize,
} from '@/domain/controlCenter';
import { CONTROL_COLUMNS, controlItem, planControlPlacement, restoreControlLayout } from './layout';
import { getControlDefinition } from './registry';
import { samePosition } from '@/shared/grid/placement';

// 不依赖 JSON 键的排列顺序，正常刷新不写回偏好。
function needsMigration(
  raw: ControlCenterLayout,
  restored: ControlCenterLayout,
  ignoreDefaultPlaybackUpgrade = false,
) {
  return (
    raw.brightness !== restored.brightness ||
    raw.mediaLayoutExplicit !== restored.mediaLayoutExplicit ||
    !Array.isArray(raw.menuBar) ||
    raw.menuBar.length !== restored.menuBar.length ||
    restored.menuBar.some((id, index) => raw.menuBar[index] !== id) ||
    raw.items.length !== restored.items.length ||
    restored.items.some((item, index) => {
      const saved = raw.items[index];
      const upgradedDefault =
        ignoreDefaultPlaybackUpgrade &&
        saved?.controlId === 'music-playback' &&
        saved.id === 'control-music-playback' &&
        item.controlId === 'now-playing';
      return (
        (!upgradedDefault && (saved?.controlId !== item.controlId || saved.id !== item.id)) ||
        saved.size !== item.size ||
        !samePosition(saved.position, item.position)
      );
    })
  );
}

export const useControlCenterStore = defineStore('control-center', () => {
  const settings = usePreferencesStore();
  const layout = shallowRef(restoreControlLayout(undefined));
  const items = computed(() => layout.value.items);
  const menuBar = computed(() => layout.value.menuBar);
  const brightnessPreview = ref<number>();
  const brightness = computed(() => brightnessPreview.value ?? layout.value.brightness ?? 100);

  function setBrightness(value: number, preview = false) {
    if (!Number.isFinite(value) || !items.value.some((item) => item.controlId === 'brightness'))
      return;
    const level = Math.min(100, Math.max(MIN_PAGE_BRIGHTNESS, Math.round(value)));
    brightnessPreview.value = preview ? level : undefined;
    if (preview) return;
    if (level === (layout.value.brightness ?? 100)) return applyDeferred();
    const next = { ...layout.value };
    if (level === 100) delete next.brightness;
    else next.brightness = level;
    commit(next, false);
  }

  const persistError = ref(false);
  const canUndo = ref(false);
  let history: ControlCenterLayout[] = [];
  let scope:
    { storage: ScopedStorage; saved?: ControlCenterLayout; queue: Promise<void> } | undefined;
  let editing = false;
  let deferred = false;

  function applySyncedControls(storage: ScopedStorage) {
    if (!scope || scope.storage !== storage || scope.saved !== layout.value) return;
    deferred = editing || brightnessPreview.value !== undefined;
    if (deferred || settings.preferencePending || settings.preferenceConflict) return;
    const next = restoreControlLayout(settings.readExtra('controlCenter'));
    if (!needsMigration(layout.value, next)) return;
    scope.saved = next;
    layout.value = next;
    history = [];
    canUndo.value = false;
    persistError.value = false;
  }

  function applyDeferred() {
    if (deferred && scope) applySyncedControls(scope.storage);
  }

  function setEditing(value: boolean) {
    editing = value;
    if (!value) applyDeferred();
  }

  function restoreStorage(storage: ScopedStorage | null, value: unknown) {
    deferred = false;
    const raw = storage ? settings.readExtra<ControlCenterLayout>('controlCenter') : undefined;
    brightnessPreview.value = undefined;
    layout.value = restoreControlLayout(raw);
    const migrated =
      // 默认播放卡片的替换只在读取时生效，不为此自动写回云端布局。
      raw?.version === 1 && Array.isArray(raw.items) && needsMigration(raw, layout.value, true);
    scope = storage
      ? { storage, saved: migrated ? undefined : layout.value, queue: Promise.resolve() }
      : undefined;
    if (migrated) void flush().catch(() => {});
    history = [];
    canUndo.value = false;
    persistError.value = false;
  }

  function flush(): Promise<void> {
    const target = scope;
    if (!target) return Promise.resolve();
    const next = layout.value;
    const write = target.queue.then(async () => {
      if (scope !== target) return;
      if (target.saved !== next) {
        if (!(await settings.writeExtra('controlCenter', next))) throw new Error('control-center');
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
    brightnessPreview.value = undefined;
    deferred = false;
    if (snapshot) history = [...history, layout.value].slice(-20);
    canUndo.value = history.length > 0;
    layout.value = { ...next, mediaLayoutExplicit: true };
    void flush().catch(() => {});
  }

  function commitItems(next: ControlCenterItem[]) {
    if (next.length === items.value.length && next.every((item, i) => item === items.value[i]))
      return;
    const updated = { ...layout.value, items: next };
    if (!next.some((item) => item.controlId === 'brightness')) delete updated.brightness;
    commit(updated);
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
    if (!previous) return;
    // 撤销布局调整时，保留其后用户单独调节的页面亮度。
    if (
      previous.items.some((item) => item.controlId === 'brightness') &&
      items.value.some((item) => item.controlId === 'brightness')
    ) {
      commit({ ...previous, brightness: layout.value.brightness }, false);
    } else commit(previous, false);
  }

  return {
    items,
    menuBar,
    brightness,
    setBrightness,
    clearBrightnessPreview: () => {
      brightnessPreview.value = undefined;
      applyDeferred();
    },
    setEditing,
    applySyncedControls,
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
