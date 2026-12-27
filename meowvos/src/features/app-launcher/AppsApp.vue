<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { AppLauncherHost } from '@/contracts/windows';
import { useWindowCommands } from '@/shared/windows/commands';
import type { SystemApp } from '@/domain/systemApps';
import type { Translate } from '@/i18n';
import { AppIcon, UiIcon } from '@/shared/icons';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';

const props = defineProps<{
  t: Translate;
  host?: AppLauncherHost;
  launch: (windowId: string) => void;
  closeLauncher: () => void;
}>();

const root = ref<HTMLElement>();
const compact = ref(false);
let observer: ResizeObserver | undefined;
const query = ref('');
const input = ref<HTMLInputElement>();
const grid = ref<HTMLElement>();
const selected = ref<string>();
const preview = shallowRef<readonly string[]>();
const menu = shallowRef<{ app: SystemApp; x: number; y: number; trigger: HTMLElement }>();

const apps = computed(() => props.host?.apps() ?? []);
const byId = computed(() => new Map<string, SystemApp>(apps.value.map((app) => [app.id, app])));
const order = computed(() =>
  [...new Set([...(props.host?.order() ?? []), ...byId.value.keys()])].filter((id) =>
    byId.value.has(id),
  ),
);
const terms = computed(() => query.value.trim().toLowerCase().split(/\s+/).filter(Boolean));
const visible = computed(() =>
  (preview.value ?? order.value).flatMap((id) => {
    const app = byId.value.get(id);
    if (!app) return [];
    const searchable = [props.t(app.titleKey), app.title, ...app.search].join(' ').toLowerCase();
    return terms.value.every((term) => searchable.includes(term)) ? [app] : [];
  }),
);

const menuEntries = computed<MenuEntry[]>(() => {
  const id = menu.value?.app.id;
  if (!id || !props.host) return [];
  return [
    { id: 'open', label: props.t('window.launchDockPin') },
    { id: 'before', label: props.t('desktop.moveBefore'), disabled: order.value.indexOf(id) <= 0 },
    {
      id: 'after',
      label: props.t('desktop.moveAfter'),
      disabled: order.value.indexOf(id) >= order.value.length - 1,
    },
    {
      id: 'desktop',
      label: props.t(
        props.host.hasShortcut(id) ? 'desktop.removeAppShortcut' : 'desktop.addAppShortcut',
      ),
      icon: 'layout-grid',
      divider: true,
    },
    {
      id: 'dock',
      label: props.t(props.host.isPinned(id) ? 'window.removeDockPin' : 'desktop.pinApp'),
      icon: props.host.isPinned(id) ? 'unpin' : 'pin',
    },
  ];
});

watch(query, () => {
  selected.value = undefined;
  menu.value = undefined;
  finishDrag();
});
watch(
  () => props.host?.interactive(),
  (interactive) => {
    if (interactive) return;
    menu.value = undefined;
    finishDrag();
  },
);

const currentResult = computed(
  () => visible.value.find((app) => app.id === selected.value) ?? visible.value[0],
);
function launch(app: SystemApp): void {
  query.value = '';
  selected.value = undefined;
  props.launch(app.windowId);
}

function showMenu(event: MouseEvent | KeyboardEvent, app: SystemApp): void {
  if (!props.host?.interactive() || !(event.currentTarget instanceof HTMLElement)) return;
  event.preventDefault();
  event.stopPropagation();
  finishDrag();
  const trigger = event.currentTarget;
  const rect = trigger.getBoundingClientRect();
  const point =
    event instanceof MouseEvent && (event.clientX || event.clientY)
      ? { x: event.clientX, y: event.clientY }
      : { x: rect.left, y: rect.bottom };
  menu.value = { app, ...point, trigger };
}

function selectMenu(action: string): void {
  const app = menu.value?.app;
  menu.value = undefined;
  if (!app) return;
  if (action === 'before' || action === 'after') {
    const next = [...order.value];
    const i = next.indexOf(app.id),
      target = i + (action === 'before' ? -1 : 1);
    if (i < 0 || target < 0 || target >= next.length) return;
    next.splice(i, 1);
    next.splice(target, 0, app.id);
    props.host?.saveOrder(next);
  }
  if (action === 'open') launch(app);
  if (action === 'desktop') props.host?.toggleShortcut(app.id);
  if (action === 'dock') props.host?.togglePin(app.id);
}

function columns(): number {
  return grid.value
    ? Math.max(1, getComputedStyle(grid.value).gridTemplateColumns.split(' ').length)
    : 1;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.defaultPrevented || menu.value || pointer) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (query.value) {
      query.value = '';
      input.value?.focus();
    } else props.closeLauncher();
    return;
  }
  const focused = event.target === input.value;
  const currentId = focused
    ? selected.value
    : event.target instanceof HTMLButtonElement
      ? event.target.dataset.appId
      : undefined;
  const current = visible.value.findIndex((app) => app.id === currentId);
  if (event.key === 'Enter' && focused) {
    const app = visible.value[current < 0 ? 0 : current];
    if (app) {
      event.preventDefault();
      launch(app);
    }
    return;
  }
  const offsets: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns(),
    ArrowDown: columns(),
  };
  const offset = offsets[event.key];
  if (offset === undefined || !visible.value.length) return;
  if (focused && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return;
  event.preventDefault();
  const next =
    visible.value[
      Math.max(0, Math.min(visible.value.length - 1, current < 0 ? 0 : current + offset))
    ]!;
  const tile = grid.value?.querySelector<HTMLElement>(`[data-app-id="${next.id}"]`);
  if (focused) selected.value = next.id;
  else tile?.focus({ preventScroll: true });
  tile?.scrollIntoView?.({ block: 'nearest' });
}

type DropTarget = 'launcher' | 'desktop' | 'dock';
const ghost = shallowRef<{ app: SystemApp; x: number; y: number; target?: DropTarget }>();
let pointer:
  { app: SystemApp; id: number; x: number; y: number; order: readonly string[] } | undefined;

function beginDrag(event: PointerEvent, app: SystemApp): void {
  if (
    (event.pointerType === 'touch' &&
      !(event.target instanceof Element && event.target.closest('.apps-drag-handle'))) ||
    pointer ||
    terms.value.length ||
    !event.isPrimary ||
    event.button !== 0 ||
    !props.host?.interactive()
  )
    return;
  pointer = { app, id: event.pointerId, x: event.clientX, y: event.clientY, order: order.value };
  window.addEventListener('pointermove', moveDrag, { passive: false });
  window.addEventListener('pointerup', releaseDrag);
  window.addEventListener('pointercancel', cancelPointer);
  window.addEventListener('keydown', cancelOnEscape, true);
  window.addEventListener('blur', finishDrag);
}

function sortAt(x: number, y: number, appId: string): string[] | undefined {
  const element = grid.value;
  const hit = document.elementFromPoint(x, y);
  if (!element || !hit || !element.contains(hit)) return undefined;
  const tile = element.querySelector<HTMLElement>('[data-app-id]');
  if (!tile) return undefined;
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const colCount = columns();
  const columnPitch = (rect.width + (parseFloat(style.columnGap) || 0)) / colCount;
  const rowPitch = tile.offsetHeight + (parseFloat(style.rowGap) || 0);
  const col = Math.min(colCount - 1, Math.max(0, Math.floor((x - rect.left) / columnPitch)));
  const row = Math.max(0, Math.floor((y - rect.top) / rowPitch));
  const reordered = (pointer?.order ?? order.value).filter((id) => id !== appId);
  reordered.splice(row * colCount + col, 0, appId);
  return reordered;
}

function moveDrag(event: PointerEvent): void {
  if (!pointer || event.pointerId !== pointer.id) return;
  const { clientX: x, clientY: y } = event;
  const { app } = pointer;
  if (!ghost.value) {
    if (Math.hypot(x - pointer.x, y - pointer.y) < 7) return;
    props.host?.dragging(true);
  }
  event.preventDefault();
  const sorted = sortAt(x, y, app.id);
  preview.value = sorted;
  const target = sorted ? 'launcher' : props.host?.drop(app.id, x, y, false);
  ghost.value = { app, x, y, target };
}

function releaseDrag(event: PointerEvent): void {
  if (!pointer || event.pointerId !== pointer.id) return;
  if (ghost.value) {
    const { app } = pointer;
    const { clientX: x, clientY: y } = event;
    const sorted = sortAt(x, y, app.id);
    if (sorted) props.host?.saveOrder(sorted);
    else props.host?.drop(app.id, x, y, true);
  }
  finishDrag();
}

function cancelPointer(event: PointerEvent): void {
  if (event.pointerId === pointer?.id) finishDrag();
}

function cancelOnEscape(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  finishDrag();
}

function finishDrag(): void {
  if (!pointer) return;
  pointer = undefined;
  if (ghost.value) props.host?.dragging(false);
  ghost.value = undefined;
  preview.value = undefined;
  window.removeEventListener('pointermove', moveDrag);
  window.removeEventListener('pointerup', releaseDrag);
  window.removeEventListener('pointercancel', cancelPointer);
  window.removeEventListener('keydown', cancelOnEscape, true);
  window.removeEventListener('blur', finishDrag);
}

const hosted = useWindowCommands(() => [
  {
    id: 'view.search-apps',
    section: 'view',
    label: props.t('desktop.searchApps'),
    icon: 'search',
    placement: compact.value ? 'trailing' : undefined,
    enabled: !!input.value && !ghost.value,
    invoke: () => input.value?.focus({ preventScroll: true }),
  },
]);

onMounted(() => {
  function measure() {
    const width = root.value?.clientWidth ?? 0;
    compact.value = hosted && width > 0 && width <= 480;
  }
  measure();
  if (root.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(root.value);
  }
});
onBeforeUnmount(() => {
  observer?.disconnect();
  finishDrag();
});
</script>

<template>
  <section ref="root" class="apps-window" @keydown="onKeydown">
    <div class="apps-toolbar">
      <div class="apps-search">
        <UiIcon v-if="!compact" name="search" :size="17" aria-hidden="true" />
        <input
          ref="input"
          v-model="query"
          type="search"
          aria-describedby="launcher-result"
          :aria-label="t('desktop.searchApps')"
          :placeholder="t('desktop.searchApps')"
          @blur="selected = undefined"
        />
        <button
          v-if="query"
          type="button"
          :aria-label="t('common.clearSearch')"
          @click="
            query = '';
            input?.focus();
          "
        >
          <UiIcon name="close" :size="16" />
        </button>
      </div>
    </div>
    <div v-reveal-scrollbar class="apps-scroll desktop-app-scroll">
      <p class="sr-only" id="launcher-result" role="status">
        {{
          currentResult
            ? t('desktop.searchSelection', {
                count: visible.length,
                title: t(currentResult.titleKey),
              })
            : ''
        }}
      </p>
      <div ref="grid" class="apps-grid" data-app-grid>
        <TransitionGroup name="apps-tile">
          <button
            v-for="app in visible"
            :key="app.id"
            type="button"
            class="apps-tile"
            :class="{
              'apps-tile-selected': selected === app.id,
              'apps-tile-grabbed': ghost?.app.id === app.id,
            }"
            :data-app-id="app.id"
            @pointerdown="beginDrag($event, app)"
            @click="launch(app)"
            @contextmenu="showMenu($event, app)"
            @keydown.context-menu="showMenu($event, app)"
            @keydown.shift.f10="showMenu($event, app)"
          >
            <span v-if="!terms.length && host" class="apps-drag-handle" aria-hidden="true"
              ><UiIcon name="move" :size="16"
            /></span>
            <AppIcon :name="app.icon" size="58px" />
            <span>{{ t(app.titleKey) }}</span>
          </button>
        </TransitionGroup>
      </div>
      <p v-if="!visible.length" class="apps-empty" role="status">{{ t('desktop.noAppsFound') }}</p>
    </div>
    <Teleport to="body">
      <ContextMenu
        v-if="menu"
        :key="menu.app.id"
        :x="menu.x"
        :y="menu.y"
        :anchor="menu.trigger"
        :return-target="menu.trigger"
        :entries="menuEntries"
        style="z-index: 1200"
        @close="menu = undefined"
        @select="selectMenu"
      />
      <div
        v-if="ghost"
        class="apps-drag-preview"
        :data-drop-target="ghost.target"
        :style="{ left: `${ghost.x}px`, top: `${ghost.y}px` }"
        aria-hidden="true"
      >
        <AppIcon :name="ghost.app.icon" size="58px" />
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.apps-window {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  height: 100%;
  padding-block: 12px;
}
.apps-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  width: min(28rem, calc(100% - 36px));
  margin-inline: auto;
}
.apps-search {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 9px;
  min-height: var(--desktop-search-height, 40px);
  margin-inline: auto;
  padding-inline: 12px 5px;
  border-radius: var(--radius-control);
  color: var(--text-secondary);
  background: var(--meowv-os-input-bg);
}
.apps-search:focus-within {
  background: var(--meowv-os-focus);
}
.apps-search input {
  flex: 1;
  min-width: 0;
  color: var(--text);
  font-size: var(--text-body-size);
  outline: none;
}
.apps-search input::-webkit-search-cancel-button {
  display: none;
}
.apps-search button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
}
.apps-search button:hover {
  background: var(--meowv-os-hover);
}
.apps-scroll {
  overflow: hidden auto;
  padding: 0 18px 12px;
}
.apps-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 92px), 1fr));
  gap: 12px 8px;
}
.apps-drag-handle {
  display: none;
}
@media (any-pointer: coarse) {
  .apps-drag-handle {
    display: grid;
    position: absolute;
    right: 0;
    top: 0;
    place-items: center;
    touch-action: none;
    min-width: 30px;
    min-height: 30px;
    border-radius: var(--radius-control-compact);
    background: var(--surface);
  }
}
.apps-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  height: 91px;
  border-radius: var(--radius-card);
  color: var(--text);
  font-size: var(--text-caption-size);
  text-align: center;
  touch-action: pan-y pinch-zoom;
  user-select: none;
}
.apps-tile:hover,
.apps-tile:focus-visible,
.apps-tile-selected {
  background: var(--meowv-os-selected);
}
.apps-tile-grabbed {
  opacity: 0.22;
}
.apps-tile-move {
  transition: transform 180ms ease;
}
.apps-empty {
  margin-block: 24px;
  color: var(--text-secondary);
  text-align: center;
}
.apps-drag-preview {
  position: fixed;
  z-index: 1201;
  pointer-events: none;
  transform: translate(-50%, -50%);
  opacity: 0.78;
}
.apps-drag-preview[data-drop-target] {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .apps-tile-move {
    transition: none;
  }
}
</style>
