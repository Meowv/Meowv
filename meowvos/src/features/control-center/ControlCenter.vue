<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { CONTROL_SPANS, type ControlCenterItem, type ControlSize } from '@/domain/controlCenter';
import { FlipManager, toFlipRect } from '@/shared/drag/flipAnimation';
import { UiIcon } from '@/shared/icons';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { restorePopupFocus } from '@/shared/windows/popupFocus';
import ControlDetail from './ControlDetail.vue';
import ControlGallery from './ControlGallery.vue';
import ControlTile from './ControlTile.vue';
import { CONTROL_COLUMNS, controlRows, controlSlots } from './layout';
import { getControlDefinition, type ControlDefinition } from './registry';
import type { ControlRuntime } from './runtime';
import { useControlCenterStore } from './store';
import { useControlDrag } from './useControlDrag';
import './control-center.css';

const props = defineProps<{ inset: number; runtime: ControlRuntime; editing: boolean }>();
const emit = defineEmits<{ close: []; 'update:editing': [value: boolean] }>();
const store = useControlCenterStore();
const panel = ref<HTMLElement>();
const grid = ref<HTMLElement>();
const scroller = ref<HTMLElement>();
const editButton = ref<HTMLButtonElement>();
const detailElement = ref<HTMLElement>();
const drag = useControlDrag(store, grid, scroller);
const { ghost, target, preview } = drag;
const detail = shallowRef<{ definition: ControlDefinition; trigger: HTMLElement }>();
const menu = shallowRef<{
  x: number;
  y: number;
  trigger: HTMLElement;
  id: string;
  size: ControlSize;
  item?: ControlCenterItem;
}>();
let locateAnimation: Animation | undefined;
const flip = new FlipManager({ durationMs: 200 });
const ghostDefinition = computed(() => ghost.value && getControlDefinition(ghost.value.id));
const gridSource = computed(() =>
  ghost.value?.origin === 'grid'
    ? store.items.find((item) => item.controlId === ghost.value?.id)
    : undefined,
);
const tiles = computed(() =>
  preview.value.flatMap((item) => {
    const definition = getControlDefinition(item.controlId);
    return definition ? [{ item, definition }] : [];
  }),
);
const rows = computed(() =>
  props.editing
    ? Math.max(controlRows(store.items) + 1, controlRows(preview.value))
    : controlRows(tiles.value.map(({ item }) => item)),
);
const vacantCells = computed(() => {
  if (
    !props.editing ||
    !ghost.value ||
    ghost.value.origin === 'menu' ||
    (ghost.value.origin === 'gallery' &&
      store.items.some((item) => item.controlId === ghost.value?.id))
  )
    return [];
  const occupied = new Set<number>();
  for (const slot of controlSlots(preview.value).values()) {
    for (let row = slot.row; row < slot.row + slot.rows; row++) {
      for (let col = slot.col; col < slot.col + slot.cols; col++)
        occupied.add(row * CONTROL_COLUMNS + col);
    }
  }
  return Array.from({ length: rows.value * CONTROL_COLUMNS }, (_, index) => index).filter(
    (index) => !occupied.has(index),
  );
});
const menuEntries = computed<MenuEntry[]>(() => {
  const selected = menu.value;
  if (!selected) return [];
  const definition = getControlDefinition(selected.id)!;
  const t = props.runtime.t;
  const entries: MenuEntry[] = [];
  if (selected.item && definition.sizes.length > 1) {
    entries.push({
      id: 'layout',
      label: t('widget.gallery.size'),
      grid: definition.sizes.map((size) => ({
        id: size,
        label: size.replace('x', '×'),
        checked: selected.size === size,
      })),
    });
  }
  if (!selected.item) {
    const existing = store.items.some((item) => item.controlId === selected.id);
    entries.push({
      id: 'add',
      icon: existing ? 'search' : 'add',
      label: t(existing ? 'controlCenter.locate' : 'controlCenter.add', {
        name: t(definition.title),
        size: selected.size.replace('x', '×'),
      }),
    });
  }
  if (definition.supportsMenuBar) {
    const pinned = store.menuBar.includes(definition.id);
    entries.push({
      id: pinned ? 'unpin' : 'pin',
      icon: pinned ? 'unpin' : 'pin',
      label: t(pinned ? 'controlCenter.removePin' : 'controlCenter.pin'),
      divider: !!selected.item,
    });
  }
  if (selected.item)
    entries.push({
      id: 'remove',
      icon: 'delete',
      label: t('widget.deleteWidget'),
      divider: true,
    });
  return entries;
});

function tilePosition(item: ControlCenterItem) {
  const { cols, rows } = CONTROL_SPANS[item.size];
  return {
    gridColumn: `${item.position.col + 1} / span ${cols}`,
    gridRow: `${item.position.row + 1} / span ${rows}`,
  };
}

function elements() {
  return Array.from(grid.value?.querySelectorAll<HTMLElement>('[data-control-item]') ?? []);
}

watch(
  preview,
  () => {
    if (!props.editing || !grid.value) return;
    flip.cancelRunning();
    flip.snapshot(
      elements().map((element) => [
        element.dataset.controlItem!,
        toFlipRect(element.getBoundingClientRect()),
      ]),
    );
    void nextTick(() => {
      const current = elements();
      flip.play((id) => current.find((node) => node.dataset.controlItem === id) ?? null);
    });
  },
  { flush: 'pre' },
);

function disableGallery(element: Element) {
  if (element instanceof HTMLElement) element.inert = true;
}

function focus() {
  panel.value?.focus({ preventScroll: true });
}

async function setEditing(value: boolean) {
  drag.cancel();
  locateAnimation?.cancel();
  menu.value = undefined;
  detail.value = undefined;
  emit('update:editing', value);
  await nextTick();
  if (value)
    panel.value
      ?.querySelector<HTMLInputElement>('input[type="search"]')
      ?.focus({ preventScroll: true });
  else restorePopupFocus(editButton.value ?? panel.value);
}

function closeDetail() {
  const trigger = detail.value?.trigger;
  detail.value = undefined;
  if (trigger)
    void nextTick(() => {
      const replacement =
        trigger.dataset.controlTrigger &&
        elements()
          .find((element) => element.dataset.controlItem === trigger.dataset.controlTrigger)
          ?.querySelector<HTMLElement>('.control-tile-button');
      restorePopupFocus(trigger.isConnected ? trigger : replacement || panel.value);
    });
}

function openDetail(definition: ControlDefinition, item: ControlCenterItem, trigger: HTMLElement) {
  trigger.dataset.controlTrigger = item.id;
  detail.value = { definition, trigger };
  void nextTick(() => detailElement.value?.focus({ preventScroll: true }));
}

function escape() {
  if (drag.cancel()) return true;
  if (menu.value) {
    const { trigger } = menu.value;
    menu.value = undefined;
    restorePopupFocus(trigger);
    return true;
  }
  if (detail.value) {
    closeDetail();
    return true;
  }
  if (!props.editing) return false;
  void setEditing(false);
  return true;
}

function openMenu(
  event: MouseEvent | KeyboardEvent,
  id: string,
  size: ControlSize,
  item?: ControlCenterItem,
) {
  if (!props.editing || ghost.value) return;
  const trigger = event.currentTarget as HTMLElement;
  const box = trigger.getBoundingClientRect();
  const hasPointer =
    'clientX' in event && (event.detail > 0 || event.clientX !== 0 || event.clientY !== 0);
  menu.value = {
    trigger,
    id,
    size,
    item,
    x: hasPointer ? event.clientX : box.left,
    y: hasPointer ? event.clientY : box.bottom,
  };
  if (!menuEntries.value.length) menu.value = undefined;
}

async function addOrLocate(id: string, size: ControlSize) {
  if (!props.editing) return;
  if (!store.items.some((item) => item.controlId === id)) store.add(id, size);
  await nextTick();
  const item = store.items.find((item) => item.controlId === id);
  if (!item) return;
  const tile = elements().find((node) => node.dataset.controlItem === item.id);
  tile?.scrollIntoView?.({ block: 'nearest' });
  const hit = tile?.querySelector<HTMLElement>('.control-edit-hit');
  locateAnimation?.cancel();
  if (hit?.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    locateAnimation = hit.animate(
      [{ boxShadow: '0 0 0 2px var(--meowv-os-accent)' }, { boxShadow: '0 0 0 2px transparent' }],
      { duration: 850, easing: 'ease-out' },
    );
  } else hit?.focus({ preventScroll: true });
}

function applyMenu(action: string) {
  const selected = menu.value;
  menu.value = undefined;
  if (!selected) return;
  if (action === 'pin') store.pin(selected.id);
  else if (action === 'unpin') store.unpin(selected.id);
  else if (action === 'add') void addOrLocate(selected.id, selected.size);
  else if (action === 'remove' && selected.item) remove(selected.item);
  else if (selected.item) store.resize(selected.item.id, action as ControlSize);
}

function remove(item: ControlCenterItem) {
  store.remove(item.id);
  void nextTick(focus);
}

function undoLayout(event: KeyboardEvent) {
  if (
    !props.editing ||
    (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]'))
  )
    return;
  event.preventDefault();
  store.undo();
}

function gridKeys(event: KeyboardEvent, item: ControlCenterItem) {
  if (!event.altKey) return;
  const deltas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const offset = deltas[event.key as keyof typeof deltas];
  if (!offset) return;
  event.preventDefault();
  store.move(item.id, { col: item.position.col + offset[0]!, row: item.position.row + offset[1]! });
}

function pinPointer(event: PointerEvent, id: string) {
  if (props.editing) drag.begin(event, { origin: 'menu', id, size: '1x1' });
}

watch(
  () => detail.value?.definition && props.runtime.available(detail.value.definition),
  (available) => {
    if (available === false) closeDetail();
  },
);

watch(
  () => store.persistError,
  (failed) => {
    if (failed)
      panel.value
        ?.querySelector('[data-control-save-error]')
        ?.scrollIntoView?.({ block: 'nearest' });
  },
);

watch(
  () => props.editing,
  (value) => store.setEditing(value),
  { immediate: true, flush: 'sync' },
);
onMounted(focus);
onBeforeUnmount(() => {
  store.setEditing(false);
  flip.clear();
  locateAnimation?.cancel();
});
defineExpose({ focus, escape, pinPointer, suppressClick: drag.suppressClick });
</script>

<template>
  <div
    class="control-center-overlay"
    :data-control-drag-target="target?.kind"
    @click.capture="drag.suppressClick"
  >
    <div
      class="control-center-backdrop"
      aria-hidden="true"
      @click.stop="!editing && emit('close')"
      @contextmenu.stop.prevent
    />
    <section
      ref="panel"
      tabindex="-1"
      class="control-center-panel"
      :class="{ 'control-editing': editing }"
      role="dialog"
      :aria-label="runtime.t('menuBar.controlCenter')"
      :style="{ '--control-inset': inset + 'px' }"
      data-control-center
      data-system-popover
      data-ignore-space-lock
      data-no-stage
      @contextmenu.stop.prevent
      @keydown.ctrl.z.exact="undoLayout"
      @keydown.meta.z.exact="undoLayout"
    >
      <Transition name="control-gallery" @before-leave="disableGallery">
        <ControlGallery
          v-if="editing"
          :runtime="runtime"
          @close="setEditing(false)"
          :dragging="!!ghost"
          @add="addOrLocate"
          @drag="(event, id, size) => drag.begin(event, { origin: 'gallery', id, size })"
          @menu="openMenu"
        />
      </Transition>
      <div class="control-board">
        <p
          v-if="store.persistError"
          class="control-save-error"
          role="status"
          data-control-save-error
        >
          {{ runtime.t('controlCenter.saveFailed') }}
          <button type="button" @click="store.flush().catch(() => {})">
            {{ runtime.t('controlCenter.retry') }}
          </button>
        </p>
        <section
          v-if="detail"
          ref="detailElement"
          class="control-detail context-menu-glass liquid-lite"
          tabindex="-1"
        >
          <ControlDetail
            :definition="detail.definition"
            :runtime="runtime"
            back
            @close="closeDetail"
          />
        </section>
        <div v-else ref="scroller" v-reveal-scrollbar class="control-board-scroll">
          <div ref="grid" class="control-grid" :style="{ '--grid-rows': Math.max(1, rows) }">
            <p v-if="!tiles.length && !ghost" class="control-empty">
              {{ runtime.t('controlCenter.empty') }}
            </p>
            <span
              v-for="index in vacantCells"
              :key="'cell-' + index"
              class="control-vacant"
              aria-hidden="true"
              :style="{
                gridColumn: (index % CONTROL_COLUMNS) + 1,
                gridRow: Math.floor(index / CONTROL_COLUMNS) + 1,
              }"
            />
            <span
              v-if="gridSource"
              class="control-drag-source"
              :style="tilePosition(gridSource)"
              aria-hidden="true"
            />
            <template v-for="{ item, definition } in tiles" :key="item.id">
              <span
                v-if="ghost?.id === definition.id && target?.kind === 'grid'"
                class="control-drop-slot"
                :style="tilePosition(item)"
                aria-hidden="true"
              />
              <div
                v-else-if="gridSource?.id !== item.id"
                class="control-grid-item"
                :style="tilePosition(item)"
                :data-control-item="item.id"
                :data-pending="runtime.busy(definition) || undefined"
                :class="{ 'control-edit-unavailable': editing && !runtime.available(definition) }"
              >
                <ControlTile
                  :definition="definition"
                  :runtime="runtime"
                  :size="item.size"
                  :preview="editing"
                  @detail="openDetail(definition, item, $event)"
                />
                <template v-if="editing">
                  <button
                    type="button"
                    class="control-edit-hit"
                    :aria-label="
                      runtime.t('controlCenter.editControl', { name: runtime.t(definition.title) })
                    "
                    aria-haspopup="menu"
                    @keydown="gridKeys($event, item)"
                    @pointerdown="
                      drag.begin($event, { origin: 'grid', id: definition.id, size: item.size })
                    "
                    @click="openMenu($event, definition.id, item.size, item)"
                    @contextmenu.stop.prevent="openMenu($event, definition.id, item.size, item)"
                    @keydown.shift.f10.stop.prevent="
                      openMenu($event, definition.id, item.size, item)
                    "
                  />
                  <button
                    type="button"
                    class="control-remove editor-remove"
                    :aria-label="
                      runtime.t('controlCenter.remove', { name: runtime.t(definition.title) })
                    "
                    @click="remove(item)"
                  >
                    <UiIcon name="remove" :size="13" />
                  </button>
                </template>
              </div>
            </template>
          </div>
        </div>
        <button
          v-if="!editing && !detail"
          ref="editButton"
          type="button"
          class="control-edit-button"
          @click="setEditing(true)"
        >
          {{ runtime.t('controlCenter.edit') }}
        </button>
      </div>
    </section>

    <ContextMenu
      v-if="menu"
      :x="menu.x"
      :y="menu.y"
      :entries="menuEntries"
      :return-target="menu.trigger"
      :draggable="false"
      :aria-label="runtime.t(getControlDefinition(menu.id)!.title)"
      class="control-context-menu"
      @close="menu = undefined"
      @select="applyMenu"
    />

    <div
      v-if="ghost && ghostDefinition"
      class="control-drag-ghost"
      aria-hidden="true"
      :style="{
        left: ghost.x + 'px',
        top: ghost.y + 'px',
        '--span-cols': CONTROL_SPANS[ghost.size].cols,
        '--span-rows': CONTROL_SPANS[ghost.size].rows,
      }"
    >
      <ControlTile :definition="ghostDefinition" :runtime="runtime" :size="ghost.size" preview />
    </div>
  </div>
</template>
