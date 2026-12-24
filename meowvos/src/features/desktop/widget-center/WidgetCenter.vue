<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  reactive,
  shallowRef,
  watch,
  type CSSProperties,
} from 'vue';
import type { DesktopItem, DesktopPosition, WidgetSize } from '@/domain/desktop';
import { readStickyNoteConfig, type WidgetConfig } from '@/domain/widget';
import { NoteSelector, useNotesStore } from '@/features/notes';
import {
  WidgetConfigPanel,
  useCopyPoetry,
  WidgetGallery,
  WidgetRenderer,
  type WidgetConfigSaveState,
  type WidgetSelection,
} from '@/features/widgets';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { getWidgetPixelSize, type GridMetrics, type GridSlot } from '../engine/gridMetrics';
import DesktopWidgetTile from '../items/DesktopWidgetTile.vue';
import { desktopItemTitle } from '../items/itemTitle';
import { buildWidgetSizeMenu, widgetSizeFromMenuId } from '../items/widgetSizeMenu';
import {
  widgetVariantFromMenuId,
  widgetVariantMenu,
  canEditWidgetFromMenu,
  widgetEditMenuLabel,
} from '../items/widgetItemMenu';
import {
  CENTER_COLUMNS,
  CENTER_EDGE,
  centerGridMetrics,
  createCenterWidget,
  type CenterWidget,
} from './widgetCenterLayout';
import { useWidgetCenterStore } from './widgetCenterStore';
import { useWidgetCenterDrag } from './useWidgetCenterDrag';
import './widget-center.css';

const props = defineProps<{
  desktopMetrics: GridMetrics;
  width: number;
  inset: number;
  language: string;
  timeZone?: string;
  t: Translate;
}>();
const emit = defineEmits<{
  close: [];
  open: [item: DesktopItem];
  openUrl: [url: string];
  openApp: [windowId: string, payload?: string];
}>();
const store = useWidgetCenterStore();
const notes = useNotesStore();
const editing = defineModel<boolean>('editing', { default: false });
const scroll = ref<HTMLElement | null>(null);
const grid = ref<HTMLElement | null>(null);
const action = ref<HTMLButtonElement | null>(null);
const gallery = ref<HTMLElement | null>(null);
const lastAdded = shallowRef<WidgetSelection | null>(null);
const context = shallowRef<{ id: string; x: number; y: number; trigger?: HTMLElement }>();
const configId = ref<string>();
const configItem = computed(() => configId.value && store.findItem(configId.value));
const saveState = reactive<WidgetConfigSaveState>({
  canSave: true,
  saving: false,
  validating: false,
});
const noteChoice = shallowRef<{ selection: WidgetSelection } | { item: CenterWidget }>();
const creatingNote = ref(false);
let mounted = true;

const metrics = computed(() =>
  centerGridMetrics(props.desktopMetrics, Math.max(1, props.width - CENTER_EDGE * 2)),
);
const pixelSize = (size: WidgetSize) => getWidgetPixelSize(size, metrics.value);
const dimensions = computed(() => ({
  '--center-width': `${pixelSize('large').width}px`,
  '--center-edge': `${CENTER_EDGE}px`,
  '--center-menu-inset': `${props.inset}px`,
}));
const { active, ghost, preview, start, cancel, animate, consumeClick, resetClickSuppression } =
  useWidgetCenterDrag(grid, scroll, metrics, store, addSelection);
const shownSlots = computed(() => preview.value?.slots ?? store.slots);
const gridStyle = computed<CSSProperties>(() => {
  const { columnWidth, rowHeight, gap } = metrics.value;
  const rows = Math.max(
    editing.value ? 1 : 0,
    ...[...store.slots.values()].map((slot) => slot.row + slot.rows),
  );
  return {
    gridTemplateColumns: `repeat(${CENTER_COLUMNS}, ${columnWidth}px)`,
    gridAutoRows: `${rowHeight}px`,
    gap: `${gap}px`,
    minHeight: `${Math.max(0, (rows + (active.value ? 4 : 0)) * (rowHeight + gap) - gap)}px`,
  };
});
const ghostStyle = computed(() => {
  if (!ghost.value) return;
  const { item, x, y } = ghost.value;
  const { width, height } = pixelSize(item.widgetSize);
  return { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` };
});

function slotStyle(slot?: GridSlot) {
  return (
    slot && {
      gridColumn: `${slot.col + 1} / span ${slot.cols}`,
      gridRow: `${slot.row + 1} / span ${slot.rows}`,
    }
  );
}

function disableLeavingGallery(element: Element) {
  if (element instanceof HTMLElement) element.inert = true;
}

function toggleEditing() {
  if (editing.value) {
    cancel();
    context.value = undefined;
    editing.value = false;
    lastAdded.value = null;
    action.value?.focus({ preventScroll: true });
  } else {
    editing.value = true;
    void nextTick(() => gallery.value?.querySelector('input')?.focus({ preventScroll: true }));
  }
}

function escape() {
  if (cancel()) return true;
  if (context.value) context.value = undefined;
  else if (configId.value) configId.value = undefined;
  else if (noteChoice.value) noteChoice.value = undefined;
  else if (editing.value) toggleEditing();
  else return false;
  return true;
}

function openWidget(item: CenterWidget) {
  if (editing.value) {
    const trigger = grid.value?.querySelector<HTMLElement>(
      `[data-item-id="${CSS.escape(item.id)}"]`,
    );
    if (trigger) {
      const { left, bottom } = trigger.getBoundingClientRect();
      openContext(item, left, bottom);
    }
    return;
  }
  if (item.widgetType === 'stickyNote') {
    const config = readStickyNoteConfig(item.widgetConfig, item.widgetSize);
    if (
      config?.mode !== 'single' ||
      !notes.find(config.noteId) ||
      notes.find(config.noteId)?.deletedAt
    ) {
      noteChoice.value = { item };
      return;
    }
  }
  emit('open', item);
}

function onNoteAction(item: CenterWidget) {
  if (!editing.value) noteChoice.value = { item };
}

function grabTile(item: CenterWidget, event: PointerEvent) {
  if (!editing.value) return;
  if (
    event.target instanceof Element &&
    event.target.closest('input, textarea, select, [contenteditable], [data-no-drag]')
  )
    return;
  context.value = undefined;
  start(item, event);
}

function suppressDraggedClick(event: MouseEvent) {
  if (!consumeClick(event)) return;
  event.preventDefault();
  event.stopPropagation();
}

function grabSelection(selection: WidgetSelection, event: PointerEvent) {
  context.value = undefined;
  start(
    createCenterWidget('widget-center-preview', selection.type, selection.size, selection.config),
    event,
    selection,
  );
}

function addSelection(
  selection: WidgetSelection,
  position?: DesktopPosition,
  config?: WidgetConfig,
) {
  if (!editing.value) return;
  if (selection.type === 'stickyNote' && !config && !selection.config) {
    void createNote({ selection }, position);
    return;
  }
  const id = store.addWidget(selection.type, selection.size, config ?? selection.config, position);
  if (id) lastAdded.value = { ...selection };
  else
    showToast(props.t('menuBar.widgetPlacementFailed'), {
      kind: 'warning',
      key: 'widget-center-placement',
    });
  return id;
}

function noteConfig(id: string): WidgetConfig<'stickyNote'> {
  return { widgetType: 'stickyNote', mode: 'single', noteId: id };
}

function chooseNote(id: string) {
  const choice = noteChoice.value;
  if (!choice) return;
  if ('item' in choice) store.updateConfig(choice.item.id, noteConfig(id));
  else animate(() => addSelection(choice.selection, undefined, noteConfig(id)));
  noteChoice.value = undefined;
}

async function createNote(request = noteChoice.value, position?: DesktopPosition) {
  if (!request || creatingNote.value) return;
  const originalDialog = noteChoice.value;
  creatingNote.value = true;
  const currentRequest = () =>
    mounted && (originalDialog ? noteChoice.value === originalDialog : editing.value);
  try {
    const note = await notes.create(async (id) => {
      if (!currentRequest()) return false;
      const config = noteConfig(id);
      return store.persistNotePlacement(() => {
        if ('item' in request) return store.updateConfig(request.item.id, config);
        let placed = false;
        animate(() => {
          placed = Boolean(
            store.addWidget(request.selection.type, request.selection.size, config, position),
          );
        });
        return placed;
      });
    });
    if (!currentRequest()) return;
    if (!note) {
      showToast(props.t('menuBar.widgetPlacementFailed'), { kind: 'warning' });
      return;
    }
    if ('selection' in request) lastAdded.value = { ...request.selection };
    noteChoice.value = undefined;
  } catch {
    if (mounted) showToast(props.t('menuBar.widgetNoteFailed'), { kind: 'error' });
  } finally {
    creatingNote.value = false;
  }
}

function positionLeavingTile(element: Element) {
  if (!(element instanceof HTMLElement)) return;
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = element;
  Object.assign(element.style, {
    position: 'absolute',
    gridColumn: 'auto',
    gridRow: 'auto',
    left: `${offsetLeft}px`,
    top: `${offsetTop}px`,
    width: `${offsetWidth}px`,
    height: `${offsetHeight}px`,
  });
  element.inert = true;
}

function remove(item: CenterWidget) {
  if (!editing.value) return;
  animate(() => store.removeWidget(item.id));
  void nextTick(() => {
    if (document.activeElement === document.body) action.value?.focus({ preventScroll: true });
  });
}

function openContext(item: CenterWidget, x: number, y: number) {
  if (!editing.value || active.value) return;
  const trigger = grid.value?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(item.id)}"]`);
  context.value = { id: item.id, x, y, trigger: trigger ?? undefined };
}

function keyboardContext(item: CenterWidget, event: KeyboardEvent) {
  if (editing.value && event.altKey && !active.value) {
    const slot = store.slots.get(item.id);
    const offsets = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    } as const;
    const delta = offsets[event.key as keyof typeof offsets];
    if (slot && delta) {
      event.preventDefault();
      animate(() =>
        store.moveWidget(item.id, {
          col: Math.max(0, Math.min(CENTER_COLUMNS - slot.cols, slot.col + delta[0])),
          row: Math.max(0, slot.row + delta[1]),
        }),
      );
      return;
    }
  }
  if (
    !editing.value ||
    !(event.currentTarget instanceof HTMLElement) ||
    !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  const { left, bottom } = event.currentTarget.getBoundingClientRect();
  openContext(item, left, bottom);
}

const copyPoetry = useCopyPoetry(props.t);
const contextEntries = computed<MenuEntry[]>(() => {
  const item = context.value && store.findItem(context.value.id);
  if (!item) return [];
  return [
    ...(canEditWidgetFromMenu(item)
      ? [{ id: 'edit', label: widgetEditMenuLabel(item, props.t), icon: 'edit' as const }]
      : []),
    ...buildWidgetSizeMenu(item, props.t),
    ...widgetVariantMenu(item, props.t),
    { id: 'delete', label: props.t('widget.deleteWidget'), icon: 'delete', divider: true },
  ];
});

function contextAction(id: string) {
  const item = context.value && store.findItem(context.value.id);
  context.value = undefined;
  if (!item || !editing.value) return;
  if (id === 'poetry-copy' && item.widgetType === 'poetry') return copyPoetry();
  if (id === 'delete') remove(item);
  else if (id === 'edit' && canEditWidgetFromMenu(item)) configId.value = item.id;
  else {
    const size = widgetSizeFromMenuId(id, item);
    const config = widgetVariantFromMenuId(id, item);
    if (size && size !== item.widgetSize) {
      animate(() => {
        if (!store.resizeWidget(item.id, size))
          showToast(props.t('menuBar.widgetPlacementFailed'), { kind: 'warning' });
      });
    }
    if (config) store.updateConfig(item.id, config);
  }
}

function saveConfig(id: string, config: WidgetConfig, size?: WidgetSize) {
  if (id !== configId.value) return;
  if (!store.updateConfig(id, config, true, size)) {
    showToast(props.t('menuBar.widgetPlacementFailed'), { kind: 'warning' });
    return;
  }
  configId.value = undefined;
}

function onKeydown(event: KeyboardEvent) {
  if (
    !editing.value ||
    event.defaultPrevented ||
    event.isComposing ||
    configId.value ||
    noteChoice.value ||
    !(event.metaKey || event.ctrlKey) ||
    event.shiftKey ||
    event.key.toLowerCase() !== 'z' ||
    (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]'))
  )
    return;
  event.preventDefault();
  animate(store.rollback);
}

watch(
  () => props.width,
  () => {
    cancel();
  },
);
onBeforeUnmount(() => {
  mounted = false;
});
defineExpose({ escape, focus: () => action.value?.focus({ preventScroll: true }) });
</script>

<template>
  <div
    class="widget-center-root"
    :style="dimensions"
    data-widget-center-root
    data-no-stage
    data-ignore-space-lock
    @click.stop
    @pointerdown.capture="resetClickSuppression"
    @contextmenu.prevent.stop
    @keydown="onKeydown"
  >
    <div class="widget-center-backdrop" aria-hidden="true" @click="!editing && emit('close')" />
    <section
      class="widget-center"
      :class="{ 'widget-center-editing': editing }"
      role="dialog"
      :aria-label="t('menuBar.widgetCenter')"
      data-widget-center
      @click.capture="suppressDraggedClick"
    >
      <div ref="scroll" class="widget-center-scroll" data-widget-center-scroll>
        <div ref="grid" class="widget-center-grid" :style="gridStyle">
          <div
            v-if="preview"
            class="widget-center-target"
            :style="slotStyle(preview.target)"
            aria-hidden="true"
          />
          <TransitionGroup
            name="widget-center-item"
            move-class="widget-center-static"
            @before-leave="positionLeavingTile"
          >
            <div
              v-for="item in store.items"
              :key="item.id"
              class="widget-center-item"
              :style="
                slotStyle(
                  active?.item.id === item.id ? store.slots.get(item.id) : shownSlots.get(item.id),
                )
              "
              :data-center-tile="item.id"
              :class="{ 'widget-center-source': active?.item.id === item.id }"
            >
              <DesktopWidgetTile
                :item="item"
                class="h-full w-full"
                :tabindex="0"
                @pointerdown="grabTile(item, $event)"
                @click="openWidget(item)"
                @keydown.enter.self="openWidget(item)"
                @keydown.space.self.stop.prevent="openWidget(item)"
                @keydown="keyboardContext(item, $event)"
                @context="({ x, y }) => openContext(item, x, y)"
              >
                <WidgetRenderer
                  :item="item"
                  :language="language"
                  :time-zone="timeZone"
                  :t="t"
                  surface="center"
                  :inert="editing || undefined"
                  @open-detail="openWidget(item)"
                  @note-action="onNoteAction(item)"
                  @open-url="emit('openUrl', $event)"
                  @open-app="(...args) => emit('openApp', ...args)"
                />
              </DesktopWidgetTile>
              <button
                v-if="editing"
                type="button"
                class="widget-center-remove editor-remove"
                :aria-label="t('menuBar.removeWidget', { name: desktopItemTitle(item, t) })"
                @click="remove(item)"
              >
                <UiIcon name="remove" :size="13" :stroke="2.4" />
              </button>
            </div>
          </TransitionGroup>
        </div>
      </div>
      <button
        ref="action"
        type="button"
        class="widget-center-action"
        :class="editing ? 'editor-done' : 'context-menu-glass'"
        data-widget-center-edit
        @click="toggleEditing"
      >
        {{ t(editing ? 'menuBar.widgetDone' : 'menuBar.editWidgets') }}
      </button>
    </section>

    <Transition name="widget-center-gallery" @before-leave="disableLeavingGallery">
      <section
        v-if="editing"
        ref="gallery"
        class="widget-center-gallery editor-panel desktop-app-window context-menu-glass"
        :aria-label="t('desktop.widgets')"
      >
        <WidgetGallery
          :t="t"
          :pixel-size="pixelSize"
          :dragging="!!active"
          :last-added="lastAdded"
          @add="
            (selection, event) => {
              if (!consumeClick(event)) animate(() => addSelection(selection));
            }
          "
          @grab="grabSelection"
          @choose-note="(selection) => (noteChoice = { selection })"
        >
          <template #preview="{ item }">
            <DesktopWidgetTile
              :item="item"
              preview
              class="gallery-tile-content top-0 left-0 origin-top-left"
              aria-hidden="true"
              inert
            >
              <WidgetRenderer
                :item="item"
                :language="language"
                :time-zone="timeZone"
                :t="t"
                preview
              />
            </DesktopWidgetTile>
          </template>
        </WidgetGallery>
      </section>
    </Transition>

    <div v-if="context" class="widget-center-menu">
      <ContextMenu
        :x="context.x"
        :y="context.y"
        :entries="contextEntries"
        :return-target="context.trigger"
        @select="contextAction"
        @close="context = undefined"
      />
    </div>

    <div
      v-if="ghost"
      class="widget-center-drag"
      :data-status="ghost.status"
      :style="ghostStyle"
      data-center-drag
      inert
    >
      <DesktopWidgetTile :item="ghost.item" preview class="h-full w-full">
        <WidgetRenderer
          :item="ghost.item"
          :language="language"
          :time-zone="timeZone"
          :t="t"
          preview
        />
      </DesktopWidgetTile>
    </div>

    <MeowvOSModal
      v-if="configItem"
      :key="configItem.id"
      :title="`${desktopItemTitle(configItem, t)} · ${t('widget.config.title')}`"
      :close-label="t('common.close')"
      :confirm-label="t('desktop.save')"
      :confirm-disabled="
        !saveState.save || !saveState.canSave || saveState.saving || saveState.validating
      "
      :max-width="440"
      :draggable="false"
      :maximizable="false"
      z-index="var(--system-layer-dialog)"
      @close="configId = undefined"
      @confirm="saveState.save?.()"
    >
      <WidgetConfigPanel
        :item="configItem"
        :language="language"
        :time-zone="timeZone"
        :t="t"
        :save-state="saveState"
        @save="saveConfig"
      />
    </MeowvOSModal>
    <MeowvOSModal
      v-if="noteChoice"
      :title="t('notes.choose')"
      :close-label="t('common.close')"
      :max-width="365"
      :draggable="false"
      :maximizable="false"
      z-index="var(--system-layer-dialog)"
      @close="noteChoice = undefined"
    >
      <div class="widget-center-notes">
        <NoteSelector
          :t="t"
          :title="t('notes.search')"
          :allow-new="!creatingNote"
          @choose="chooseNote"
          @new="createNote()"
        />
      </div>
    </MeowvOSModal>
  </div>
</template>
