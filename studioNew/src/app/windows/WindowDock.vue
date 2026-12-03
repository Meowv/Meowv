<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { DockEntry } from '@/contracts/windows';
import DockEntryIcon from './DockEntryIcon.vue';
import AppIcon from './AppIcon.vue';
import type { Translate } from '@/i18n';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';

const props = defineProps<{
  entries: readonly DockEntry[];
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
    @contextmenu.prevent.stop
  >
    <ul
      class="window-dock-tray pointer-events-auto flex min-w-0 max-w-full items-center overflow-x-auto"
      :class="{ 'is-drop-target': dropIndex !== undefined }"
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
      >
        <button
          type="button"
          class="window-dock-button group relative flex items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/85"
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
          @pointerenter="(event) => event.pointerType !== 'touch' && showHint(event, entry.title)"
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
          >
            <DockEntryIcon
              v-if="entry.site"
              :item="entry.site"
              :favicon-base-url="faviconBaseUrl ?? ''"
            />
            <AppIcon v-else :icon="entry.icon" />
          </span>
          <span
            v-if="entry.windowId"
            aria-hidden="true"
            class="window-dock-running absolute size-1 rounded-full"
            :class="entry.minimized ? 'ring-1 ring-white/65' : 'bg-white/80'"
          />
        </button>
      </li>
    </ul>
    <div
      v-if="hint && !menu"
      class="window-dock-hint fixed whitespace-normal break-words rounded-lg border border-white/15 bg-zinc-900/95 px-3 py-1.5 text-center text-xs text-white shadow-lg"
      :style="{ '--dock-hint-x': `${hint.x}px`, top: `${hint.y - 9}px` }"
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
  --dock-icon-size: 48px;
  --dock-button-size: 60px;
  --dock-item-gap: 8px;
  --dock-tray-padding: 10px;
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
    inset 0 1px 0 rgb(255 255 255 / 34%),
    inset 0 -1px 0 rgb(32 45 68 / 9%),
    0 10px 30px rgb(12 22 40 / 15%);
  backdrop-filter: blur(var(--glass-blur, 24px)) saturate(145%);
  -webkit-backdrop-filter: blur(var(--glass-blur, 24px)) saturate(145%);
  scrollbar-width: none;
  transition: background-color 150ms ease;
}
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
  border-radius: var(--radius-icon, 18px);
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
  bottom: -5px;
}
.window-dock-hint {
  left: clamp(7rem, var(--dock-hint-x), calc(100vw - 7rem));
  max-width: min(13rem, calc(100vw - 2rem));
  transform: translate(-50%, -100%);
}
@media (max-width: 639px) {
  .window-dock {
    --dock-icon-size: 38px;
    --dock-button-size: 48px;
    --dock-item-gap: 5px;
    --dock-tray-padding: 8px;
  }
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
  .window-dock-button:hover .window-dock-icon {
    transform: translateY(-4px) scale(1.09);
  }
}
@media (prefers-reduced-motion: reduce) {
  .window-dock-tray,
  .window-dock-button {
    transition: none;
  }
}
@media (forced-colors: active) {
  .window-dock-tray {
    outline: 1px solid CanvasText;
  }
}
</style>
