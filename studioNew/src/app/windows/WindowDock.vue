<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { DOCK_DEFAULTS, dockMetrics, type DockPreferences } from '@/domain/dock';
import type { DockEntry } from '@/contracts/windows';
import DockEntryIcon from './DockEntryIcon.vue';
import AppIcon from './AppIcon.vue';
import type { Translate } from '@/i18n';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';

const props = defineProps<{
  entries: readonly DockEntry[];
  preferences?: DockPreferences;
  viewportWidth?: number;
  holdOpen?: boolean;
  dropIndex?: number;
  faviconBaseUrl?: string;
  activeId?: string;
  disabled?: boolean;
  t: Translate;
}>();

const emit = defineEmits<{
  activate: [entry: DockEntry, trigger: HTMLElement];
  dragPin: [key: string, event: PointerEvent];
  unpin: [key: string];
  minimize: [id: string];
  close: [id: string];
}>();

const hint = ref<{ title: string; trigger: HTMLElement; x: number; y: number }>();
const menu = ref<{ key: string; x: number; y: number; trigger: HTMLElement }>();
const dock = computed(() => props.preferences ?? DOCK_DEFAULTS);
const metrics = computed(() => dockMetrics(dock.value.dockSize));
const tray = ref<HTMLElement>();
const revealed = ref(false);
const focused = ref(false);
const hovered = ref<number>();
const bouncing = ref(0);
const visible = computed(() => !dock.value.dockAutoHide || revealed.value || focused.value || !!menu.value || props.holdOpen || bouncing.value > 0);
const overflow = computed(() => {
  const { button, gap, padding } = metrics.value;
  return props.entries.length * (button + gap) + padding * 2 + 32 > (props.viewportWidth ?? 1280) - 24;
});
let timer: ReturnType<typeof setTimeout> | undefined;
let pointerFrame = 0;

function reveal(delay = 0): void {
  clearTimeout(timer);
  if (!delay) revealed.value = true;
  else timer = setTimeout(() => { revealed.value = true; }, delay);
}

function leave(): void {
  clearTimeout(timer);
  timer = setTimeout(() => { revealed.value = false; }, 350);
}

function onFocusOut(event: FocusEvent): void {
  focused.value = event.relatedTarget instanceof Node && !!tray.value?.contains(event.relatedTarget);
}

function focusDock(): void {
  reveal();
  void nextTick(() => tray.value?.querySelector('button')?.focus({ preventScroll: true }));
}

function magnify(event: PointerEvent, index: number): void {
  if (event.pointerType === 'touch') return;
  cancelAnimationFrame(pointerFrame);
  pointerFrame = requestAnimationFrame(() => { hovered.value = index; });
}

function clearMagnification(): void {
  cancelAnimationFrame(pointerFrame);
  hovered.value = undefined;
}

function magnification(index: number): number {
  if (hovered.value === undefined) return 1;
  const distance = Math.abs(index - hovered.value);
  const weight = [1, 0.42, 0.12][distance] ?? 0;
  return 1 + (dock.value.dockMagnification - 1) * weight;
}

watch(() => props.entries.filter(entry => entry.windowId).map(entry => entry.key), (running, previous) => {
  if (!dock.value.dockBounce || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  for (const key of running) {
    if (previous.includes(key)) continue;
    const element = tray.value?.querySelector(`[data-dock-item="${CSS.escape(key)}"] [data-dock-visual]`);
    if (!element?.animate) continue;
    const animation = element.animate([
      { transform: 'none' }, { transform: 'translateY(-13px)', offset: 0.26 },
      { transform: 'none', offset: 0.49 }, { transform: 'translateY(-5px)', offset: 0.69 },
      { transform: 'none' },
    ], { duration: 510, easing: 'ease-in-out' });
    bouncing.value++;
    const done = () => { bouncing.value--; };
    void animation.finished.then(done, done);
  }
}, { flush: 'post' });

onBeforeUnmount(() => {
  clearTimeout(timer);
  cancelAnimationFrame(pointerFrame);
});

const menuItem = computed(() => props.entries.find((entry) => entry.key === menu.value?.key));
const menuEntries = computed<MenuEntry[]>(() => {
  const entry = menuItem.value;
  if (!entry) return [];
  const entries: MenuEntry[] = [
    {
      id: 'activate',
      label: props.t(
        entry.windowId
          ? entry.minimized
            ? 'window.restoreWindow'
            : 'window.bringToFront'
          : 'window.launchDockPin',
      ),
    },
  ];
  if (entry.windowId) {
    if (!entry.minimized) entries.push({ id: 'minimize', label: props.t('window.minimize') });
    entries.push({ id: 'close', label: props.t('window.closeWindow'), divider: true });
  }
  if (entry.pinned)
    entries.push({ id: 'unpin', label: props.t('window.removeDockPin'), divider: true });
  return entries;
});

function activate(entry: DockEntry, event: MouseEvent): void {
  const trigger = event.currentTarget;
  if (!props.disabled && trigger instanceof HTMLElement) emit('activate', entry, trigger);
}

function showHint(event: Event, title: string): void {
  if (props.disabled || menu.value || !(event.currentTarget instanceof HTMLElement)) return;
  const trigger = event.currentTarget;
  const rect = trigger.getBoundingClientRect();
  hint.value = { title, trigger, x: rect.left + rect.width / 2, y: rect.top };
}

function hideHint(event: Event): void {
  const trigger = hint.value?.trigger;
  if (trigger !== event.currentTarget) return;
  if (event.type === 'pointerleave' && trigger === document.activeElement) return;
  hint.value = undefined;
}

function openMenu(key: string, event: MouseEvent | KeyboardEvent): void {
  if (props.disabled || !(event.currentTarget instanceof HTMLElement)) return;
  if (
    event instanceof KeyboardEvent &&
    event.key !== 'ContextMenu' &&
    !(event.key === 'F10' && event.shiftKey)
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  const trigger = event.currentTarget;
  const rect = trigger.getBoundingClientRect();
  hint.value = undefined;
  menu.value = { key, x: rect.left, y: rect.top, trigger };
}

function pick(action: string): void {
  const entry = menuItem.value;
  const trigger = menu.value?.trigger;
  menu.value = undefined;
  if (props.disabled || !entry || !trigger) return;
  switch (action) {
    case 'activate':
      emit('activate', entry, trigger);
      break;
    case 'minimize':
      if (entry.windowId) emit('minimize', entry.windowId);
      break;
    case 'unpin':
      emit('unpin', entry.key);
      break;
    case 'close':
      if (entry.windowId) emit('close', entry.windowId);
      break;
  }
}

watch([() => props.disabled, menuItem], ([disabled, item]) => {
  if (disabled || !item) {
    menu.value = undefined;
    if (disabled) hint.value = undefined;
  }
});
watch(
  () => props.entries,
  (entries) => {
    if (
      hint.value &&
      !entries.some((entry) => entry.key === hint.value?.trigger.dataset.dockItem)
    ) {
      hint.value = undefined;
    }
  },
);
</script>

<template>
  <nav
    class="window-dock pointer-events-none absolute inset-x-0 flex justify-center px-3"
    :aria-label="t('window.dock')"
    data-window-dock
    :style="{
      '--dock-icon-size': `${dock.dockSize}px`, '--dock-button-size': `${metrics.button}px`,
      '--dock-item-gap': `${metrics.gap}px`, '--dock-tray-padding': `${metrics.padding}px`,
    }"
    @contextmenu.prevent.stop
  >
    <button v-if="dock.dockAutoHide" type="button" class="dock-reveal" :tabindex="visible ? -1 : 0"
      :aria-hidden="visible || undefined" :aria-label="t('settings.dock.reveal')"
      @pointerenter="reveal(100)" @pointerleave="leave" @click="focusDock" />
    <ul
      ref="tray"
      class="window-dock-tray flex min-w-0 max-w-full items-center"
      :class="{ 'is-drop-target': dropIndex !== undefined, 'is-hidden': !visible, 'overflow-x-auto': overflow }"
      :inert="!visible || undefined"
      @pointerenter="reveal()"
      @pointerleave="leave(); clearMagnification()"
      @focusin="focused = true"
      @focusout="onFocusOut"
      data-dock-tray
      @scroll.passive="hint = undefined"
    >
      <li v-if="!entries.length" class="flex h-11 items-center px-3 text-xs text-white/75">
        {{ t('window.dockEmpty') }}
      </li>
      <li
        v-for="(entry, index) in entries"
        :key="entry.key"
        class="window-dock-entry shrink-0"
        :class="{ 'has-separator': index > 0 && !entry.pinned && entries[index - 1]?.pinned }"
        :style="{ zIndex: hovered === index ? 1 : undefined }"
      >
        <button
          type="button"
          class="window-dock-button group relative flex items-center justify-center focus-visible:bg-white/10"
          :class="[
            entry.windowId && activeId === entry.windowId && 'is-active',
            entry.pinned && 'touch-pan-x',
          ]"
          :data-dock-window="entry.windowId"
          :data-dock-item="entry.key"
          :data-dock-pinned="entry.pinned ? '' : undefined"
          :data-dock-minimized="entry.minimized ? '' : undefined"
          :aria-label="
            t(
              entry.windowId
                ? entry.minimized
                  ? 'window.restoreFromDock'
                  : 'window.activateFromDock'
                : 'window.openDockPin',
              {
                title: entry.title,
              },
            )
          "
          :aria-controls="entry.windowId"
          :aria-current="entry.windowId && activeId === entry.windowId ? 'true' : undefined"
          aria-haspopup="menu"
          :aria-expanded="menu?.key === entry.key"
          @pointerenter="(event) => { if (event.pointerType !== 'touch') { showHint(event, entry.title); magnify(event, index) } }"
          @pointerleave="hideHint"
          @focus="showHint($event, entry.title)"
          @blur="hideHint"
          @contextmenu="openMenu(entry.key, $event)"
          @keydown="openMenu(entry.key, $event)"
          @pointerdown="entry.pinned && emit('dragPin', entry.key, $event)"
          @click="activate(entry, $event)"
        >
          <span
            aria-hidden="true"
            class="window-dock-icon"
            :class="entry.minimized ? 'opacity-65' : ''"
            :style="{ '--dock-scale': magnification(index) }"
          >
            <span class="block" data-dock-visual>
            <DockEntryIcon
              v-if="entry.site"
              :item="entry.site"
              :favicon-base-url="faviconBaseUrl ?? ''"
            />
            <AppIcon v-else :icon="entry.icon" />
            </span>
          </span>
          <span
            v-if="entry.windowId && dock.dockIndicators"
            aria-hidden="true"
            class="window-dock-running absolute size-1 rounded-full"
            :class="entry.minimized ? 'border border-[var(--accent)]/65' : 'bg-[var(--accent)]'"
          />
        </button>
      </li>
    </ul>
    <div
      v-if="visible && hint && !menu"
      class="window-dock-hint fixed whitespace-normal break-words rounded-lg border border-transparent bg-zinc-900/95 px-3 py-1.5 text-center text-xs text-white shadow-lg"
      :style="{ '--dock-hint-x': `${hint.x}px`, top: `${hint.y - 9 - (hovered !== undefined ? Math.max(0, (dock.dockMagnification - 1) * dock.dockSize - metrics.gap) : 0)}px` }"
      aria-hidden="true"
      data-dock-tooltip
    >
      {{ hint.title }}
    </div>
    <ContextMenu
      v-if="menu && menuItem"
      :key="menu.key"
      :x="menu.x"
      :y="menu.y"
      :entries="menuEntries"
      :return-target="menu.trigger"
      upward
      data-dock-menu
      @select="pick"
      @close="menu = undefined"
    />
  </nav>
</template>

<style scoped>
.window-dock {
  --app-icon-size: var(--dock-icon-size);
  bottom: calc(0.75rem + var(--desktop-safe-bottom, 0px));
}
.window-dock-tray {
  gap: var(--dock-item-gap);
  padding: var(--dock-tray-padding);
  border-radius: calc(var(--radius-icon, 18px) + var(--dock-tray-padding));
  background:
    linear-gradient(145deg, rgb(244 248 255 / 22%), rgb(176 190 212 / 11%)), rgb(165 180 203 / 22%);
  box-shadow:
    inset 0 -1px 0 rgb(32 45 68 / 9%),
    0 10px 30px rgb(12 22 40 / 15%);
  backdrop-filter: blur(var(--glass-blur, 24px)) saturate(145%);
  -webkit-backdrop-filter: blur(var(--glass-blur, 24px)) saturate(145%);
  scrollbar-width: none;
  pointer-events: auto;
  transition: transform 220ms ease, opacity 180ms ease, background-color 150ms ease;
}
.window-dock-tray.is-hidden {
  pointer-events: none;
  opacity: 0;
  transform: translateY(calc(100% + 0.75rem + var(--desktop-safe-bottom, 0px)));
  transition-duration: 180ms;
}
.dock-reveal {
  position: fixed;
  inset: auto 0 0;
  height: 8px;
  pointer-events: auto;
}
.dock-reveal[aria-hidden='true'] { pointer-events: none; }
.dock-reveal:focus-visible { background: rgb(255 255 255 / 25%); }
.window-dock-tray.is-drop-target {
  background-color: rgb(213 230 255 / 35%);
}
.window-dock-entry {
  position: relative;
}
.window-dock-entry.has-separator {
  padding-left: 18px;
  margin-left: 6px;
}
.window-dock-entry.has-separator::before {
  content: '';
  position: absolute;
  top: 11px;
  bottom: 11px;
  left: 0;
  width: 1px;
  background: rgb(238 244 255 / 36%);
  box-shadow: 1px 0 0 rgb(35 48 71 / 11%);
}
.window-dock-button {
  width: var(--dock-button-size);
  height: var(--dock-button-size);
  border-radius: calc(var(--dock-icon-size) * 0.32);
  transition: background-color 150ms ease;
}
.window-dock-button:hover,
.window-dock-button:focus-visible,
.window-dock-button.is-active {
  background: rgb(255 255 255 / 11%);
}
.window-dock-icon {
  display: grid;
  place-items: center;
  width: var(--dock-icon-size);
  height: var(--dock-icon-size);
}
.window-dock-running {
  bottom: calc(-1 * var(--dock-tray-padding) * 0.6);
}
.window-dock-hint {
  left: clamp(7rem, var(--dock-hint-x), calc(100vw - 7rem));
  max-width: min(13rem, calc(100vw - 2rem));
  transform: translate(-50%, -100%);
}
@media (max-width: 639px) {
  .window-dock-entry.has-separator {
    padding-left: 12px;
    margin-left: 3px;
  }
  .window-dock-entry.has-separator::before {
    top: 8px;
    bottom: 8px;
  }
  .window-dock-running {
    bottom: -4px;
  }
}
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .window-dock-icon {
    transition: transform 160ms cubic-bezier(0.2, 0.7, 0.3, 1);
  }
  .window-dock-icon {
    transform: scale(var(--dock-scale, 1));
    transform-origin: bottom center;
  }
}
@media (prefers-reduced-motion: reduce) {
  .window-dock-tray,
  .window-dock-button {
    transition: none;
  }
}
</style>
