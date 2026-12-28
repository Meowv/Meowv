<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  DOCK_DEFAULTS,
  DOCK_REVEAL_EDGE_PX,
  DOCK_SIZE,
  dockMetrics,
  type DockPreferences,
} from '@/domain/dock';
import type { DockEntry } from '@/contracts/windows';
import { APPS_APP_ID } from '@/domain/systemApps';
import SiteIcon from '@/shared/site-icons/SiteIcon.vue';
import AppIcon from './AppIcon.vue';
import FolderPreviewIcon from '@/shared/site-icons/FolderPreviewIcon.vue';
import { FolderGlyph } from '@/shared/icons';
import type { Translate } from '@/i18n';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';

import {
  dockBounceFrames,
  dockExpansionAt,
  dockWeight,
  followMotion,
  motionPresets,
} from './motionPresets';

const props = defineProps<{
  entries: readonly DockEntry[];
  preferences?: DockPreferences;
  viewportWidth?: number;
  holdOpen?: boolean;
  previewMagnification?: boolean;
  dropIndex?: number;
  draggingKey?: string | null;
  faviconBaseUrl?: string;
  activeId?: string;
  disabled?: boolean;
  t: Translate;
}>();

const emit = defineEmits<{
  activate: [entry: DockEntry, trigger: HTMLElement];
  dragPin: [key: string, event: PointerEvent];
  unpin: [key: string];
  pin: [key: string];
  hide: [key: string];
  quit: [key: string];
}>();

const hint = ref<{ title: string; trigger: HTMLElement; x: number; y: number }>();
const menu = ref<{ key: string; x: number; y: number; trigger: HTMLElement }>();
const dock = computed(() => props.preferences ?? DOCK_DEFAULTS);
function hasSeparator(index: number): boolean {
  return index > 0 && !props.entries[index]?.pinned && !!props.entries[index - 1]?.pinned;
}
const available = computed(() => Math.max(0, (props.viewportWidth ?? 1280) - 24));
const canMagnify = ref(false);
const separatorCount = computed(
  () => props.entries.filter((_, index) => hasSeparator(index)).length,
);
const effectiveSize = computed(() => {
  const count = props.entries.length;
  const configured = dock.value.dockSize;
  if (!count) return configured;
  const minimum = DOCK_SIZE.min;
  let widestFit = 0;
  for (let size = configured; size >= minimum; size--) {
    const { button, gap, padding, separator } = dockMetrics(size);
    const width =
      count * button + (count - 1) * gap + 2 * padding + separatorCount.value * separator;
    if (width > available.value) continue;
    widestFit ||= size;
    const reserve = canMagnify.value
      ? Math.min(count, motionPresets.dock.radius) *
        size *
        Math.max(0, dock.value.dockMagnification - 1)
      : 0;
    if (width + reserve <= available.value) return size;
  }
  return widestFit || minimum;
});
const metrics = computed(() => dockMetrics(effectiveSize.value));

const trackOrder = computed(() =>
  JSON.stringify(props.entries.map(({ key, pinned }) => [key, !!pinned])),
);
const tray = ref<HTMLElement>();
const revealed = ref(false);
const focused = ref(false);
let hoverPreference: MediaQueryList | undefined;
let reducePreference: MediaQueryList | undefined;
const animations = new Map<string, Animation>();
const bouncing = ref(0);
const previewActive = computed(
  () =>
    props.previewMagnification &&
    canMagnify.value &&
    !overflow.value &&
    !props.disabled &&
    props.dropIndex === undefined &&
    !props.draggingKey &&
    dock.value.dockMagnification > 1,
);
const visible = computed(
  () =>
    !dock.value.dockAutoHide ||
    revealed.value ||
    focused.value ||
    !!menu.value ||
    props.holdOpen ||
    previewActive.value ||
    bouncing.value > 0,
);
const baseGeometry = computed(() => {
  const { button, gap, padding, separator } = metrics.value;
  let position = padding;
  const centers = props.entries.map((_, index) => {
    if (hasSeparator(index)) position += separator;
    const center = position + button / 2;
    position += button + gap;
    return center;
  });
  const width = centers.length ? position - gap + padding : 0;
  return { width, centers: centers.map((center) => center - width / 2) };
});
// 使用未放大、未平移的托盘范围，避免隐藏动画改变碰撞结果。
const trayBottom = ref(0);
function measureTrayBottom(): void {
  trayBottom.value = tray.value?.parentElement?.getBoundingClientRect().bottom ?? 0;
}
// 锁屏期间宿主为 display:none，解锁后重新读取底边。
watch(() => props.disabled, measureTrayBottom, { flush: 'post' });
const bounds = computed(() => {
  const width = Math.min(baseGeometry.value.width, available.value);
  const height = metrics.value.button + metrics.value.padding * 2;
  const left = ((props.viewportWidth ?? 1280) - width) / 2;
  return { left, right: left + width, top: trayBottom.value - height, bottom: trayBottom.value };
});
defineExpose({ inset: computed(() => metrics.value.inset), bounds, motionTarget });

const overflow = computed(() => baseGeometry.value.width > available.value);
function motionTarget(key: string, restoring: boolean): DOMRect | undefined {
  const nav = tray.value?.parentElement?.getBoundingClientRect();
  const track = tray.value?.getBoundingClientRect();
  const index = props.entries.findIndex((entry) => entry.key === key);
  const button = tray.value?.querySelector<HTMLElement>(`[data-dock-item="${CSS.escape(key)}"]`);
  const icon = button?.querySelector<HTMLElement>('.window-dock-icon')?.getBoundingClientRect();
  if (!nav || !track || !icon?.width || !icon.height || index < 0) return undefined;
  const size = effectiveSize.value;
  if (overflow.value && (icon.left < track.left - 1 || icon.right > track.right + 1))
    return undefined;
  const revealOffset = nav.top - track.top;
  // A clicked icon is already visible and can be magnified. Lock its actual
  // rectangle for restore; departures use the stable, unmagnified layout.
  if (restoring) return new DOMRect(icon.x, icon.y + revealOffset, icon.width, icon.height);
  const center = overflow.value
    ? icon.x + icon.width / 2
    : nav.x + nav.width / 2 + baseGeometry.value.centers[index]!;
  const y = icon.bottom - size + revealOffset;
  return new DOMRect(center - size / 2, y, size, size);
}

let edgeHovered = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let glintFrame = 0;
let glintX: number | undefined;
let pointerFrame = 0;
let pointerX: number | undefined;
let trayCenter = 0;
let shift = 0;
let extras: number[] = [];
let animatedEntries: HTMLElement[] = [];
let lastFrame = 0;

function reveal(delay = 0): void {
  clearTimeout(timer);
  if (!delay) revealed.value = true;
  else
    timer = setTimeout(() => {
      revealed.value = true;
    }, delay);
}

function leave(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!edgeHovered) revealed.value = false;
  }, 350);
}

function leaveRevealEdge(): void {
  if (!edgeHovered) return;
  edgeHovered = false;
  leave();
}

function followRevealEdge(event: PointerEvent): void {
  // 只监听，不用透明层覆盖贴近屏幕底部的窗口内容或拖拽目标。
  if (!dock.value.dockAutoHide || props.disabled || event.pointerType === 'touch') return;
  const inEdge =
    event.buttons === 0 &&
    event.clientY >= window.innerHeight - DOCK_REVEAL_EDGE_PX &&
    event.clientY < window.innerHeight &&
    event.clientX >= 0 &&
    event.clientX < window.innerWidth &&
    !tray.value?.parentElement?.closest('[inert]');
  if (inEdge) {
    if (edgeHovered) return;
    edgeHovered = true;
    reveal(100);
  } else if (edgeHovered) {
    leaveRevealEdge();
    if (event.target instanceof Node && tray.value?.contains(event.target)) reveal();
  }
}

function leaveViewport(event: PointerEvent): void {
  if (event.relatedTarget === null) leaveRevealEdge();
}

watch(
  [() => dock.value.dockAutoHide, () => props.disabled],
  ([autoHide, disabled], [previousAutoHide]) => {
    if (!autoHide || disabled) leaveRevealEdge();
    else if (!previousAutoHide) {
      clearTimeout(timer);
      revealed.value = false;
    }
  },
);

function onFocusOut(event: FocusEvent): void {
  focused.value =
    event.relatedTarget instanceof Node && !!tray.value?.contains(event.relatedTarget);
}

function focusDock(): void {
  reveal();
  void nextTick(() => tray.value?.querySelector('button')?.focus({ preventScroll: true }));
}

function updateHintPosition(): void {
  const current = hint.value;
  const nav = tray.value?.parentElement;
  if (!current || !nav) return;
  const index = current.trigger.parentElement
    ? animatedEntries.indexOf(current.trigger.parentElement)
    : -1;
  const { width, centers } = baseGeometry.value;
  const center = centers[index];
  const x =
    center === undefined
      ? current.x
      : trayCenter + center + dockExpansionAt(centers, extras, width, center) + shift;
  nav.style.setProperty('--dock-hint-x', `${x}px`);
  nav.style.setProperty('--dock-hint-rise', `${extras[index] ?? 0}px`);
}

function animateMagnification(now: number): void {
  pointerFrame = 0;
  const elapsed = lastFrame ? Math.min(now - lastFrame, 48) : 16;
  lastFrame = now;
  const { width, centers } = baseGeometry.value;
  const size = effectiveSize.value;
  const previewCenter = previewActive.value ? centers[Math.floor(centers.length / 2)] : undefined;
  const logicalX = pointerX === undefined ? previewCenter : pointerX - trayCenter;
  const radius = (metrics.value.button + metrics.value.gap) * motionPresets.dock.radius;
  const target = centers.map((center) =>
    logicalX === undefined
      ? 0
      : size * (dock.value.dockMagnification - 1) * dockWeight(logicalX - center, radius),
  );
  const total = target.reduce((sum, extra) => sum + extra, 0);
  const room = Math.max(0, available.value - width);
  const limit = total > room ? room / total : 1;
  const timeConstant =
    logicalX === undefined ? motionPresets.dock.release : motionPresets.dock.follow;
  let pending = false;
  extras = target.map((extra, index) => {
    const end = extra * limit;
    const previous = extras[index] ?? 0;
    const next = followMotion(previous, end, elapsed, timeConstant);
    const settled = Math.abs(next - end) < 0.1;
    if (!settled) pending = true;
    const value = settled ? end : next;
    if (value !== previous) animatedEntries[index]?.style.setProperty('--dock-extra', `${value}px`);
    return value;
  });

  const grownWidth = width + extras.reduce((sum, extra) => sum + extra, 0);
  const edgeRoom = Math.max(0, (available.value - grownWidth) / 2);
  const anchorShift =
    logicalX === undefined ? 0 : -dockExpansionAt(centers, extras, width, logicalX);
  const targetShift = Math.max(-edgeRoom, Math.min(edgeRoom, anchorShift));
  const nextShift = followMotion(shift, targetShift, elapsed, timeConstant);
  const boundedShift = Math.max(-edgeRoom, Math.min(edgeRoom, nextShift));
  const shiftSettled = Math.abs(boundedShift - targetShift) < 0.1;
  const value = shiftSettled ? targetShift : boundedShift;
  if (value !== shift) {
    shift = value;
    tray.value?.style.setProperty('--dock-track-shift', `${shift}px`);
  }
  updateHintPosition();

  if (pending || !shiftSettled) pointerFrame = requestAnimationFrame(animateMagnification);
  else {
    lastFrame = 0;
    if (logicalX === undefined) animatedEntries = [];
  }
}

function captureTrack(): boolean {
  const bounds = tray.value?.getBoundingClientRect();
  if (!tray.value || !bounds || !props.entries.length) return false;
  trayCenter = bounds.left + bounds.width / 2 - shift;
  animatedEntries = Array.from(
    tray.value.querySelectorAll<HTMLElement>(':scope > .window-dock-entry'),
  );
  return true;
}

function scheduleMagnification(): void {
  if (!animatedEntries.length && !captureTrack()) return;
  if (!pointerFrame) pointerFrame = requestAnimationFrame(animateMagnification);
}

function magnify(event: PointerEvent): void {
  if (
    event.pointerType !== 'mouse' ||
    !canMagnify.value ||
    overflow.value ||
    props.disabled ||
    props.dropIndex !== undefined ||
    props.draggingKey ||
    event.buttons !== 0 ||
    !tray.value ||
    !props.entries.length ||
    glintX === event.clientX
  )
    return;

  // 用未位移的托盘中心作原点，放大过程中由 CSS 补偿位移，无需逐帧读取布局。
  if (glintX === undefined && !captureTrack()) return;
  glintX = event.clientX;
  if (!glintFrame) {
    glintFrame = requestAnimationFrame(() => {
      glintFrame = 0;
      if (glintX !== undefined)
        tray.value?.style.setProperty('--dock-glint-x', `${glintX - trayCenter}px`);
    });
  }
  if (dock.value.dockMagnification === 1) return;
  pointerX = event.clientX;
  scheduleMagnification();
}

function clearMagnification(immediately = false): void {
  cancelAnimationFrame(glintFrame);
  glintFrame = 0;
  glintX = undefined;
  tray.value?.style.removeProperty('--dock-glint-x');
  pointerX = undefined;
  if (immediately) {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = lastFrame = 0;
    for (const entry of animatedEntries) entry.style.removeProperty('--dock-extra');
    tray.value?.style.removeProperty('--dock-track-shift');
    animatedEntries = [];
    extras = [];
    shift = 0;
    updateHintPosition();
  } else if (!pointerFrame && (extras.some((size) => size > 0) || shift !== 0)) {
    pointerFrame = requestAnimationFrame(animateMagnification);
  }
}

function clearMotion(): void {
  clearMagnification(true);
  for (const animation of animations.values()) animation.cancel();
  animations.clear();
  bouncing.value = 0;
}

watch(
  [
    trackOrder,
    effectiveSize,
    () => props.viewportWidth,
    overflow,
    () => props.disabled,
    () => props.dropIndex,
    () => props.draggingKey,
  ],
  () => {
    clearMagnification(true);
    if (previewActive.value) scheduleMagnification();
  },
  { flush: 'post' },
);

watch(
  [previewActive, () => dock.value.dockMagnification],
  () => {
    if (previewActive.value || pointerX !== undefined || extras.some((extra) => extra > 0))
      scheduleMagnification();
  },
  { flush: 'post' },
);

watch(
  () => props.entries.filter((entry) => entry.windowId).map((entry) => entry.key),
  (running, previous) => {
    for (const [key, animation] of animations) if (!running.includes(key)) animation.cancel();
    if (!dock.value.dockBounce || reducePreference?.matches) return;
    for (const key of running) {
      if (previous.includes(key) || animations.has(key)) continue;
      const element = tray.value?.querySelector(
        `[data-dock-item="${CSS.escape(key)}"] [data-dock-visual]`,
      );
      if (!element?.animate) continue;
      const animation = element.animate(
        dockBounceFrames(effectiveSize.value * motionPresets.dock.bounceHeight),
        { duration: motionPresets.dock.bounce, easing: 'linear' },
      );
      animations.set(key, animation);
      bouncing.value = animations.size;
      const done = () => {
        if (animations.get(key) !== animation) return;
        animations.delete(key);
        bouncing.value = animations.size;
      };
      void animation.finished.then(done, done);
    }
  },
  { flush: 'post' },
);

watch(
  () => dock.value.dockBounce,
  (enabled) => {
    if (!enabled) for (const animation of animations.values()) animation.cancel();
  },
);

function syncHoverPreference(): void {
  canMagnify.value = hoverPreference?.matches === true;
  clearMagnification(true);
}

onMounted(() => {
  measureTrayBottom();
  window.addEventListener('resize', measureTrayBottom);
  hoverPreference = window.matchMedia?.(
    '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
  );
  reducePreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  hoverPreference?.addEventListener?.('change', syncHoverPreference);
  syncHoverPreference();
  reducePreference?.addEventListener?.('change', clearMotion);
  window.addEventListener('pointermove', followRevealEdge, { capture: true, passive: true });
  window.addEventListener('pointerout', leaveViewport, { capture: true, passive: true });
  window.addEventListener('blur', leaveRevealEdge);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', measureTrayBottom);
  hoverPreference?.removeEventListener?.('change', syncHoverPreference);
  reducePreference?.removeEventListener?.('change', clearMotion);
  window.removeEventListener('pointermove', followRevealEdge, true);
  window.removeEventListener('pointerout', leaveViewport, true);
  window.removeEventListener('blur', leaveRevealEdge);
  clearTimeout(timer);
  clearMotion();
});

const menuItem = computed(() => props.entries.find((entry) => entry.key === menu.value?.key));
const menus = computed(() => new Map(props.entries.map((entry) => [entry.key, actionsFor(entry)])));
const menuEntries = computed(() => (menu.value ? (menus.value.get(menu.value.key) ?? []) : []));

function actionsFor(entry: DockEntry): MenuEntry[] {
  const entries: MenuEntry[] = [];
  if (entry.windowId) {
    if (!entry.minimized)
      entries.push({ id: 'hide', label: props.t('window.hide'), icon: 'remove' });
    entries.push({ id: 'quit', label: props.t('window.quit'), icon: 'close' });
  }
  const divider = !!entry.windowId;
  if (entry.pinned && entry.key !== APPS_APP_ID) {
    entries.push({ id: 'unpin', label: props.t('window.removeDockPin'), icon: 'unpin', divider });
  } else if (!entry.pinned && entry.desktopShortcut !== undefined && entry.key !== APPS_APP_ID) {
    entries.push({ id: 'pin', label: props.t('desktop.pinApp'), icon: 'pin', divider });
  }
  return entries;
}

function activate(entry: DockEntry, event: MouseEvent): void {
  const trigger = event.currentTarget;
  if (!props.disabled && trigger instanceof HTMLElement) emit('activate', entry, trigger);
}

function showHint(event: Event, title: string): void {
  if (props.disabled || menu.value || !(event.currentTarget instanceof HTMLElement)) return;
  const trigger = event.currentTarget;
  const rect = trigger.getBoundingClientRect();
  hint.value = { title, trigger, x: rect.left + rect.width / 2, y: rect.top };
  updateHintPosition();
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
  if (!menus.value.get(key)?.length) return;
  const trigger = event.currentTarget;
  const rect = trigger.getBoundingClientRect();
  hint.value = undefined;
  menu.value = { key, x: rect.left, y: rect.top, trigger };
}

function pick(action: string): void {
  const entry = menuItem.value;
  menu.value = undefined;
  if (props.disabled || !entry) return;
  switch (action) {
    case 'hide':
      emit('hide', entry.key);
      break;
    case 'pin':
      emit('pin', entry.key);
      break;
    case 'unpin':
      emit('unpin', entry.key);
      break;
    case 'quit':
      emit('quit', entry.key);
      break;
  }
}

watch([() => props.disabled, () => menuEntries.value.length], ([disabled, count]) => {
  if (disabled || !count) {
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
      '--dock-icon-size': `${effectiveSize}px`,
      '--dock-button-size': `${metrics.button}px`,
      '--dock-item-gap': `${metrics.gap}px`,
      '--dock-tray-padding': `${metrics.padding}px`,
      '--dock-tray-radius': `${metrics.radius}px`,
      '--dock-separator': `${metrics.separator}px`,
      '--dock-indicator': `${metrics.indicator}px`,
    }"
    @contextmenu.prevent.stop
  >
    <button
      v-if="dock.dockAutoHide"
      type="button"
      class="dock-reveal"
      :tabindex="visible ? -1 : 0"
      :aria-hidden="visible || undefined"
      :aria-label="t('settings.dock.reveal')"
      @click="focusDock"
    />
    <ul
      ref="tray"
      class="window-dock-tray flex min-w-0 max-w-full items-center"
      :class="{
        'is-drop-target': dropIndex !== undefined,
        'is-hidden': !visible,
        'overflow-x-auto': overflow,
      }"
      :inert="!visible || undefined"
      @pointerenter="
        reveal();
        magnify($event);
      "
      @pointermove.passive="magnify"
      @pointercancel="clearMagnification()"
      @pointerleave="
        leave();
        clearMagnification();
      "
      @focusin="focused = true"
      @focusout="onFocusOut"
      data-dock-tray
      @scroll.passive="hint = undefined"
    >
      <li
        v-if="!entries.length"
        class="flex h-11 items-center px-3 text-xs text-[var(--text-secondary)]"
      >
        {{ t('window.dockEmpty') }}
      </li>
      <li
        v-for="(entry, index) in entries"
        :key="entry.key"
        class="window-dock-entry shrink-0"
        :class="{ 'has-separator': hasSeparator(index) }"
      >
        <button
          type="button"
          class="window-dock-button relative flex items-center justify-center"
          :class="{ 'touch-pan-x': entry.pinned }"
          :data-dock-window="entry.windowId"
          :data-dock-item="entry.key"
          :data-dock-pinned="entry.pinned && entry.key !== props.draggingKey ? '' : undefined"
          :data-dock-minimized="entry.minimized ? '' : undefined"
          :data-dock-dragging="entry.key === props.draggingKey ? '' : undefined"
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
          :aria-haspopup="menus.get(entry.key)?.length ? 'menu' : undefined"
          :aria-expanded="menus.get(entry.key)?.length ? menu?.key === entry.key : undefined"
          @pointerenter="
            (event) => {
              if (event.pointerType !== 'touch') {
                showHint(event, entry.title);
                magnify(event);
              }
            }
          "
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
            <span class="grid size-full place-items-center" data-dock-visual>
              <template v-if="entry.folderCover">
                <span
                  v-if="entry.folderCover.items.length"
                  class="window-dock-folder-cover"
                  :style="{ '--cover-side': entry.folderCover.side }"
                  data-dock-folder-cover
                  data-icon-tile
                >
                  <FolderPreviewIcon
                    v-for="item in entry.folderCover.items"
                    :key="item.id"
                    :item="item"
                    :favicon-base-url="faviconBaseUrl ?? ''"
                  />
                </span>
                <FolderGlyph v-else size="72%" data-dock-empty-folder />
              </template>
              <SiteIcon
                v-else-if="entry.site"
                appearance="dock"
                :item="entry.site"
                :favicon-base-url="faviconBaseUrl ?? ''"
              />
              <AppIcon v-else :icon="entry.icon" />
            </span>
          </span>
          <span
            v-if="entry.windowId && dock.dockIndicators"
            aria-hidden="true"
            class="window-dock-running absolute rounded-full"
            :class="
              entry.minimized
                ? 'border border-[var(--meowv-os-accent)]/65'
                : 'bg-[var(--meowv-os-accent)]'
            "
          />
        </button>
      </li>
    </ul>
    <div
      v-if="visible && hint && !menu"
      class="window-dock-hint fixed whitespace-normal break-words text-center"
      :style="{ '--dock-hint-y': `${hint.y}px` }"
      aria-hidden="true"
      data-dock-tooltip
    >
      {{ hint.title }}
    </div>
    <ContextMenu
      v-if="menu && menuEntries.length"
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
  border-radius: var(--dock-tray-radius);
  position: relative;
  background: var(--liquid-sheen), var(--liquid-dock);
  box-shadow:
    var(--liquid-rim),
    var(--liquid-depth),
    0 0 0 0.5px rgb(148 163 184 / 28%),
    var(--glass-shadow);
  backdrop-filter: blur(var(--dock-blur)) saturate(var(--glass-saturation)) brightness(1.04);
  -webkit-backdrop-filter: blur(var(--dock-blur)) saturate(var(--glass-saturation)) brightness(1.04);
  scrollbar-width: none;
  pointer-events: auto;
  translate: var(--dock-track-shift, 0px) 0;
  transition:
    transform 220ms ease,
    opacity 180ms ease,
    box-shadow 180ms ease,
    background-color 180ms ease;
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
.dock-reveal[aria-hidden='true'] {
  pointer-events: none;
}
.window-dock-tray.is-drop-target {
  /* 拖入态用主题色的柔和内发光提示可放置，保留毛玻璃本体不被纯色冲淡。 */
  background-color: color-mix(in srgb, var(--accent) 22%, var(--liquid-dock));
  box-shadow:
    var(--liquid-rim),
    var(--liquid-depth),
    inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent),
    0 0 0 0.5px rgb(148 163 184 / 22%),
    0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent),
    var(--glass-shadow);
}
.window-dock-entry {
  position: relative;
}
/* 单层边缘高光，图标与运行指示器始终在其上方。 */
.window-dock-tray::before {
  content: '';
  position: absolute;
  pointer-events: none;
  inset: 0;
  border-radius: inherit;
  background-image: var(--dock-glint);
  background-repeat: no-repeat;
  background-size: 124px 100%;
  background-position: calc(50% + var(--dock-glint-x, 0px) - var(--dock-track-shift, 0px)) center;
  opacity: 0;
  transition: opacity 140ms ease-out;
}
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (update: fast) {
  .window-dock-tray:not(.is-drop-target, .overflow-x-auto):hover::before {
    opacity: 0.9;
  }
}
.window-dock-tray:not(.is-drop-target, .overflow-x-auto):active::before {
  opacity: 1;
}
.window-dock-entry.has-separator {
  padding-left: calc(var(--dock-separator) * 0.75);
  margin-left: calc(var(--dock-separator) * 0.25);
}
.window-dock-entry.has-separator::before {
  content: '';
  position: absolute;
  inset-block: calc(var(--dock-button-size) * 0.2);
  left: 0;
  width: 1px;
  background: var(--meowv-os-divider);
  box-shadow: 1px 0 0 rgb(35 48 71 / 11%);
}
.window-dock-button {
  width: calc(var(--dock-button-size) + var(--dock-extra, 0px));
  height: var(--dock-button-size);
  border-radius: calc(var(--dock-icon-size) * 0.32);
  background: transparent;
  box-shadow: none;
  /* 图标放大由脚本逐帧驱动；此处只让焦点/拖拽底色与图标透明度平滑过渡。 */
  transition:
    background-color 160ms var(--ease-out),
    opacity 160ms var(--ease-out);
}
.window-dock-button[data-dock-dragging] {
  background: var(--meowv-os-hover);
  opacity: 0.35;
}
.window-dock-icon {
  --app-icon-size: calc(var(--dock-icon-size) + var(--dock-extra, 0px));
  position: absolute;
  bottom: calc((var(--dock-button-size) - var(--dock-icon-size)) / 2);
  display: grid;
  place-items: center;
  width: calc(var(--dock-icon-size) + var(--dock-extra, 0px));
  height: calc(var(--dock-icon-size) + var(--dock-extra, 0px));
  transition: opacity 160ms var(--ease-out);
}
.window-dock-folder-cover {
  display: grid;
  width: 84%;
  height: 84%;
  grid-template: repeat(var(--cover-side), minmax(0, 1fr)) / repeat(
      var(--cover-side),
      minmax(0, 1fr)
    );
  gap: 6%;
}
.window-dock-running {
  width: var(--dock-indicator);
  height: var(--dock-indicator);
  bottom: calc(-1 * var(--dock-tray-padding) * 0.6);
  transition:
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out);
}
.window-dock-hint {
  /* macOS 悬浮标签：半透明毛玻璃药丸 + 底部尖角，文字保持高对比。 */
  --hint-fill: light-dark(rgb(246 250 255 / 62%), rgb(30 36 49 / 72%));
  --hint-sheen: linear-gradient(
    180deg,
    light-dark(rgb(255 255 255 / 46%), rgb(255 255 255 / 13%)),
    rgb(255 255 255 / 0%) 62%
  );
  --hint-edge: light-dark(rgb(255 255 255 / 78%), rgb(255 255 255 / 15%));
  --hint-ink: light-dark(rgb(20 24 31), rgb(240 244 252));
  left: clamp(7rem, var(--dock-hint-x), calc(100vw - 7rem));
  top: calc(var(--dock-hint-y) - 8px - var(--dock-hint-rise, 0px));
  max-width: min(13rem, calc(100vw - 2rem));
  transform: translate(-50%, -100%);
  padding: 5px 12px 6px;
  border: 1px solid var(--hint-edge);
  border-radius: var(--radius-control-compact);
  background: var(--hint-sheen), var(--hint-fill);
  color: var(--hint-ink);
  font-size: var(--text-control-size);
  line-height: 1.3;
  letter-spacing: 0.01em;
  text-shadow: 0 1px 0 light-dark(rgb(255 255 255 / 45%), rgb(0 0 0 / 28%));
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 45%),
    0 1px 2px rgb(8 14 26 / 14%),
    0 8px 20px rgb(8 14 26 / 16%);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturation));
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturation));
}
.window-dock-hint::before {
  /* 尖角与药丸同色，向上多探 2px 盖住底边框，避免接缝出现横线。 */
  content: '';
  position: absolute;
  bottom: -5px;
  left: 50%;
  width: 11px;
  height: 7px;
  translate: -50% 0;
  background: var(--hint-fill);
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}
@media (prefers-reduced-motion: reduce) {
  .window-dock-tray::before,
  .window-dock-tray,
  .window-dock-button,
  .window-dock-icon,
  .window-dock-running {
    transition: none;
  }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .window-dock-tray,
  .window-dock-hint {
    background: var(--surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .window-dock-hint::before {
    background: var(--surface);
  }
}
@media (forced-colors: active) {
  .window-dock-tray {
    outline: 1px solid CanvasText;
  }
  .window-dock-tray.is-drop-target {
    outline: 2px solid Highlight;
  }
}
</style>
