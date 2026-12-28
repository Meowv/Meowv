<script setup lang="ts">
import { SystemIcon, UiIcon } from '@/shared/icons';
import type { CSSProperties } from 'vue';
import { defaultT } from '@/i18n';
import { computed, inject, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import {
  clampWindowRect,
  resizeWindowRect,
  type ResizeHandle,
  type Viewport,
  type WindowRect,
} from '@/shared/windows/geometry';
import { clampPopupRect, usePopupDrag } from '@/shared/composables/usePopupDrag';
import { WINDOW_HEADER_TITLE } from '@/shared/windows/header';
import { WINDOW_COMMAND_BIND, WINDOW_COMMAND_REGISTRY } from '@/shared/windows/commands';
import WindowTitleCommand from './WindowTitleCommand.vue';
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow';
import '@/shared/ui/desktop-window/desktop-window.css';

/**
 * 浮动窗口外框。
 *
 * 复现原实现的 macOS 风格：`bg-black/30 backdrop-blur-xl`、细边框、
 * `rounded-[2rem]`、深阴影、48/56px 带红黄绿灯的标题栏、拖动标题栏移动、
 * 八向边缘缩放，以及记住此前几何的全屏切换。
 *
 * 拖动期间给 `body` 设置 `window-dragging` / `window-resizing`，避免拖动时误选文字。
 */

const props = defineProps<{
  title: string;
  closeLabel: string;
  fullscreenLabel: string;
  minimizeLabel?: string;
  minimized?: boolean;
  modal?: boolean;
  borderless?: boolean;
  stageStyle?: CSSProperties;
  minimum?: Viewport;
  bottomInset?: number;
  customTitle?: boolean;
  desktopApp?: boolean;
  rect: WindowRect;
  fullscreen: boolean;
  maximizedFrom?: WindowRect;
  flushFullscreen?: boolean;
  z: number;
  viewport: Viewport;
  /** 稳定的选择器，供测试与窗口聚焦记账使用。 */
  windowId?: string;
  /** 不可缩放对话框的隐藏指示灯。 */
  resizable?: boolean;
  maximizable?: boolean;
  /** 高度随内容变化，保持矩形中心和可用高度上限。 */
  contentSized?: boolean;
  headerStyle?: CSSProperties;
  titleStyle?: CSSProperties;
  /** 外框样式，用于传入窗口级 CSS 变量。 */
  frameStyle?: CSSProperties;
  /** 关闭动画进行中：用退场动画替换入场动画。 */
  exiting?: boolean;
  tintedHeader?: boolean;
  showEdit?: boolean;
  editLabel?: string;
  strongGlass?: boolean;
  /** 调用方提供起点与终点动画时，交由调用方控制入场。 */
  customEnterAnimation?: boolean;
}>();

const emit = defineEmits<{
  (event: 'move', rect: WindowRect): void;
  (event: 'maximize', origin: WindowRect): void;
  (event: 'drag-start'): void;
  (event: 'maximize-preview', shown: boolean): void;
  (event: 'resize', rect: WindowRect): void;
  (event: 'close'): void;
  (event: 'minimize'): void;
  (event: 'focus'): void;
  (event: 'toggle-fullscreen'): void;
  (event: 'edit'): void;
  (event: 'title-double-click'): void;
  (event: 'stage-grab', pointer: PointerEvent): void;
}>();

const registry = inject(WINDOW_COMMAND_REGISTRY, undefined);
if (registry && props.windowId) {
  const id = props.windowId;
  provide(WINDOW_COMMAND_BIND, (provider) => registry.register(id, provider));
}
const titleCommands = computed(() =>
  props.windowId ? (registry?.entries(props.windowId) ?? []) : [],
);
const leadingCommands = computed(() =>
  titleCommands.value.filter((entry) => entry.placement === 'leading'),
);
const trailingCommands = computed(() =>
  titleCommands.value.filter((entry) => entry.placement === 'trailing'),
);
const displayedTitle = computed(() =>
  props.customTitle || !props.windowId
    ? props.title
    : (registry?.title(props.windowId) ?? props.title),
);
function runTitleCommand(id: string) {
  if (props.windowId) registry?.open(props.windowId)?.run(id, 'title');
}

const filled = computed(() => props.fullscreen || !!props.maximizedFrom);
const contentSized = computed(() => props.contentSized && !filled.value);
const fillsDesktop = computed(() => props.fullscreen && !!props.minimizeLabel && !props.stageStyle);
const fillsEntireScreen = computed(
  () => props.flushFullscreen && props.fullscreen && !props.stageStyle,
);
const contentStyle = computed(() =>
  fillsEntireScreen.value ? { paddingBottom: 'var(--desktop-safe-bottom, 0px)' } : undefined,
);
const style = computed(() => ({
  left: `${props.rect.x}px`,
  top: fillsEntireScreen.value
    ? '0px'
    : `${props.rect.y + (contentSized.value ? props.rect.height / 2 : 0)}px`,
  width: `${props.rect.width}px`,
  height: fillsEntireScreen.value
    ? '100vh'
    : fillsDesktop.value
      ? `max(0px, calc(${props.rect.height - (props.bottomInset ?? 0)}px - var(--desktop-safe-bottom, 0px)))`
      : contentSized.value
        ? 'auto'
        : `${props.rect.height}px`,
  maxHeight: contentSized.value ? `${props.rect.height}px` : undefined,
  translate: contentSized.value ? '0 -50%' : undefined,
  zIndex: props.z,
  ...(props.strongGlass ? { '--meowv-os-glass-surface': 'var(--meowv-os-raised)' } : {}),
  ...props.stageStyle,
  ...props.frameStyle,
}));

const customTitleRef = ref<HTMLElement | null>(null);
provide(WINDOW_HEADER_TITLE, customTitleRef);

let lastHeaderDrag = -Infinity;

function onTitleDoubleClick(event: MouseEvent): void {
  if (
    !isDragging.value &&
    !resize &&
    performance.now() - lastHeaderDrag > 300 &&
    event.target instanceof Element &&
    !event.target.closest('[data-no-drag], button, input, select, textarea, a, [contenteditable]')
  ) {
    emit('title-double-click');
  }
}

const headerRef = ref<HTMLElement | null>(null);
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(headerRef);
let resize: {
  pointerId: number;
  handle: ResizeHandle;
  startX: number;
  startY: number;
  origin: WindowRect;
  capture?: HTMLElement;
} | null = null;

function overMenuBar(event: PointerEvent): boolean {
  const { top = 0, width } = props.viewport;
  return (
    !!props.maximizable &&
    props.resizable !== false &&
    event.clientY >= 0 &&
    event.clientY <= top &&
    event.clientX >= 0 &&
    event.clientX < width
  );
}

let previewing = false;
function previewMaximize(shown: boolean): void {
  if (shown === previewing) return;
  previewing = shown;
  emit('maximize-preview', shown);
}

// 与其他弹框共用标题栏拖拽：全屏或窄屏时禁用，缩放期间也不允许拖动。
const {
  isDragging,
  onPointerDown: onDragPointerDown,
  stop: stopDrag,
} = usePopupDrag({
  handle: headerRef,
  getRect: (event) => {
    const restored = props.maximizedFrom;
    if (!restored) return props.rect;
    // 还原后指针仍抓在标题栏的相同比例位置。
    const width = Math.min(restored.width, props.viewport.width);
    const x = event.clientX - ((event.clientX - props.rect.x) * width) / props.rect.width;
    return { ...restored, x, y: props.rect.y, width };
  },
  onDragStart: () => emit('drag-start'),
  onDragMove: (event) => previewMaximize(overMenuBar(event)),
  onDrop: (event, origin) => {
    if (overMenuBar(event)) emit('maximize', origin);
  },
  setRect: (rect) => emit('move', rect),
  onDragEnd: () => {
    previewMaximize(false);
    lastHeaderDrag = performance.now();
  },
  viewport: computed(() => props.viewport),
  clamp: (rect, viewport) =>
    contentSized.value
      ? clampPopupRect(rect, viewport)
      : clampWindowRect(rect, viewport, props.minimum),
  disabled: () =>
    !!props.stageStyle || props.fullscreen || props.viewport.width < 640 || resize !== null,
});

function startHeaderGesture(event: PointerEvent): void {
  if (!props.stageStyle) {
    onDragPointerDown(event);
  } else if (
    event.target instanceof Element &&
    !event.target.closest('[data-no-drag], button, input, a')
  ) {
    emit('stage-grab', event);
  }
}

function focusFrame(event: PointerEvent): void {
  if (event.target instanceof Element && event.target.closest('[data-no-stage]')) return;
  emit('focus');
}

function beginResize(event: PointerEvent, handle: ResizeHandle): void {
  if (
    props.minimized ||
    props.stageStyle ||
    filled.value ||
    props.resizable === false ||
    isDragging.value ||
    resize
  )
    return;
  if (event.button !== 0 || !event.isPrimary) return;
  // 不让缩放手柄夺走编辑器焦点，避免提前结束输入。
  event.preventDefault();
  event.stopPropagation();

  const capture = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
  // 快速拖出旧窗口边界时，确保松手仍落在缩放手柄上，不触发桌面点击。
  if (event.isTrusted) capture?.setPointerCapture?.(event.pointerId);
  resize = {
    pointerId: event.pointerId,
    handle,
    startX: event.clientX,
    startY: event.clientY,
    origin: { ...props.rect },
    capture,
  };
  document.body.classList.add('window-resizing');
  window.addEventListener('pointermove', onResizeMove);
  window.addEventListener('pointerup', endResize);
  window.addEventListener('pointercancel', endResize);
}

function onResizeMove(event: PointerEvent): void {
  if (resize?.pointerId !== event.pointerId) return;
  emit(
    'resize',
    resizeWindowRect(
      resize.origin,
      resize.handle,
      { dx: event.clientX - resize.startX, dy: event.clientY - resize.startY },
      props.viewport,
      props.minimum,
    ),
  );
}

function endResize(event?: PointerEvent): void {
  if (!resize || (event && event.pointerId !== resize.pointerId)) return;
  const { capture, pointerId } = resize;
  resize = null;
  if (!event && capture?.hasPointerCapture?.(pointerId)) capture.releasePointerCapture(pointerId);
  document.body.classList.remove('window-resizing');
  window.removeEventListener('pointermove', onResizeMove);
  window.removeEventListener('pointerup', endResize);
  window.removeEventListener('pointercancel', endResize);
}

const HANDLES: Array<{ handle: ResizeHandle; class: string }> = [
  { handle: 'n', class: 'left-3 right-3 top-0 h-1.5 cursor-ns-resize' },
  { handle: 's', class: 'bottom-0 left-3 right-3 h-1.5 cursor-ns-resize' },
  { handle: 'w', class: 'bottom-3 left-0 top-3 w-1.5 cursor-ew-resize' },
  { handle: 'e', class: 'bottom-3 right-0 top-3 w-1.5 cursor-ew-resize' },
  { handle: 'nw', class: 'left-0 top-0 h-4 w-6 cursor-nwse-resize' },
  { handle: 'ne', class: 'right-0 top-0 h-4 w-6 cursor-nesw-resize' },
  { handle: 'sw', class: 'bottom-1 left-1 h-5 w-5 cursor-nesw-resize' },
  { handle: 'se', class: 'bottom-1 right-1 h-5 w-5 cursor-nwse-resize' },
];

function onWindowBlur(): void {
  stopDrag();
  endResize();
}

onMounted(() => {
  window.addEventListener('blur', onWindowBlur);
});

watch(
  () => props.minimized,
  (minimized) => {
    if (minimized) {
      onWindowBlur();
      window.removeEventListener('blur', onWindowBlur);
    } else {
      window.addEventListener('blur', onWindowBlur);
    }
  },
);

onBeforeUnmount(() => {
  window.removeEventListener('blur', onWindowBlur);
  endResize();
});
</script>

<template>
  <div
    class="meowv-os-window-frame pointer-events-auto fixed flex flex-col overflow-hidden border-0"
    :class="[
      desktopApp && 'desktop-app-window',
      customEnterAnimation || exiting ? '' : 'animate-scaleIn',
      exiting && 'animate-scaleOut',
      !borderless && 'sm:border',
      stageStyle && 'stage-window-arranged',
      fullscreen && !stageStyle
        ? 'rounded-none'
        : 'rounded-[var(--radius-dialog)] md:rounded-[var(--radius-dialog-md)]',
      (!fullscreen || stageStyle) && !tintedHeader ? 'desktop-glass-light' : '',
    ]"
    :style="style"
    data-window-frame
    :data-app-window-flush="fullscreen && !stageStyle ? '' : undefined"
    :data-window-id="windowId"
    tabindex="-1"
    role="dialog"
    :aria-modal="modal !== false ? true : undefined"
    :data-window-minimized="minimized ? '' : undefined"
    :aria-label="displayedTitle"
    @pointerdown.capture="focusFrame"
  >
    <!-- 标题栏：拖动区 + 红黄绿灯 -->
    <div
      ref="headerRef"
      class="desktop-app-titlebar relative isolate grid h-12 shrink-0 touch-none select-none grid-cols-[1fr_auto_1fr] items-center overflow-hidden px-3 md:h-14 md:px-5"
      data-window-header
      data-popup-drag-handle
      :class="[
        customTitle && 'has-custom-title',
        (leadingCommands.length || trailingCommands.length) && 'has-command-title',
        tintedHeader || borderless ? '' : 'border-b border-transparent bg-[var(--meowv-os-tile)]',
      ]"
      :style="headerStyle"
      @pointerdown.capture="clearGlow"
      @pointerdown="startHeaderGesture"
      @dblclick="onTitleDoubleClick"
      @pointermove="moveGlow"
      @pointerleave="clearGlow"
    >
      <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
      <div class="col-start-1 flex items-center justify-self-start gap-3">
        <!-- 命中区避开 16px 高的角缩放手柄，灯的位置不变。 -->
        <div
          class="desktop-app-traffic hidden items-center md:flex"
          :class="
            !filled && resizable !== false && !stageStyle
              ? '[--window-light-hit-offset:5px]'
              : undefined
          "
          data-no-drag
        >
          <button
            type="button"
            class="meowv-os-window-light [--window-light-color:#ff5f56]"
            :aria-label="closeLabel"
            data-window-close
            @click.stop="emit('close')"
          >
            <SystemIcon name="window-close" :size="10" class="text-red-900" />
          </button>
          <button
            v-if="minimizeLabel"
            type="button"
            class="meowv-os-window-light [--window-light-color:#ffbd2e]"
            :aria-label="minimizeLabel"
            data-window-minimize
            @click.stop="emit('minimize')"
          >
            <SystemIcon name="window-minimize" :size="10" class="text-yellow-900" />
          </button>
          <span
            v-else
            class="rounded-full [--window-light-color:#ffbd2e] opacity-50"
            aria-hidden="true"
          />
          <button
            v-if="resizable !== false"
            type="button"
            class="meowv-os-window-light [--window-light-color:#27c93f] disabled:cursor-default disabled:opacity-45"
            :aria-label="fullscreenLabel"
            :disabled="maximizable === false"
            data-window-fullscreen
            @click.stop="emit('toggle-fullscreen')"
          >
            <SystemIcon name="window-fullscreen" :size="10" class="text-green-900" />
          </button>
          <span
            v-else
            class="rounded-full [--window-light-color:#27c93f] opacity-50"
            aria-hidden="true"
          />
        </div>
        <slot name="title-actions-start" />
        <WindowTitleCommand
          v-for="entry in leadingCommands"
          :key="entry.id"
          :entry="entry"
          @run="runTitleCommand"
        />
      </div>

      <div
        v-if="!customTitle"
        class="col-start-2 flex min-w-0 items-center justify-center gap-2 px-3"
      >
        <span
          class="desktop-app-title min-w-0 truncate text-center text-(length:--text-control-size) font-semibold"
          :class="tintedHeader ? '' : 'text-[var(--text-secondary)]'"
          :style="titleStyle"
          :title="displayedTitle"
        >
          <slot name="title">{{ displayedTitle }}</slot>
        </span>
      </div>

      <div
        v-else
        ref="customTitleRef"
        data-custom-window-title
        class="desktop-app-title col-start-2 min-w-0 text-center text-(length:--text-control-size) font-semibold text-[var(--text)]"
      />

      <div class="col-start-3 flex items-center justify-self-end gap-2" data-no-drag>
        <slot name="title-actions" />
        <button
          v-if="showEdit"
          type="button"
          class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--meowv-os-hover)] hover:text-[var(--text)]"
          :title="editLabel ?? defaultT('common.edit')"
          :aria-label="editLabel ?? defaultT('common.edit')"
          data-window-edit
          @click.stop="emit('edit')"
        >
          <UiIcon name="edit" :size="17" />
        </button>
        <WindowTitleCommand
          v-for="entry in trailingCommands"
          :key="entry.id"
          :entry="entry"
          @run="runTitleCommand"
        />
        <button
          v-if="minimizeLabel"
          type="button"
          class="desktop-app-mobile-control flex h-8 w-8 items-center justify-center rounded-lg md:hidden bg-[var(--meowv-os-control)] text-[var(--text-secondary)]"
          :aria-label="minimizeLabel"
          data-window-mobile-minimize
          @click.stop="emit('minimize')"
        >
          <span class="h-0.5 w-3 rounded-full bg-current" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="desktop-app-mobile-control flex h-8 w-8 items-center justify-center rounded-lg md:hidden bg-[var(--meowv-os-control)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--meowv-os-selected)] hover:text-[var(--text)]"
          :aria-label="closeLabel"
          data-window-mobile-close
          @click.stop="emit('close')"
        >
          <UiIcon name="close" :size="16" />
        </button>
      </div>
    </div>

    <div
      class="min-h-0 flex-1"
      :class="contentSized ? 'meowv-os-scrollbar overflow-y-auto' : 'overflow-hidden'"
      :style="contentStyle"
    >
      <slot />
    </div>

    <!-- 缩放手柄 -->
    <template v-if="!filled && resizable !== false && !stageStyle">
      <span
        v-for="entry in HANDLES"
        :key="entry.handle"
        class="absolute touch-none"
        :data-window-resize="entry.handle"
        :class="entry.class"
        @pointerdown="beginResize($event, entry.handle)"
        @lostpointercapture="endResize"
      />
    </template>
  </div>
</template>

<style scoped>
.has-command-title {
  grid-template-columns: minmax(max-content, 1fr) minmax(0, max-content) minmax(max-content, 1fr);
}
.has-command-title > .col-start-1,
.has-command-title > .col-start-3 {
  gap: 4px;
}

.stage-window-arranged {
  transition:
    transform 310ms cubic-bezier(0.2, 0.75, 0.24, 1),
    opacity 220ms ease;
  will-change: transform, opacity;
}

@media (prefers-reduced-motion: reduce) {
  .stage-window-arranged {
    transition: none;
  }
}
</style>

<style scoped>
.meowv-os-window-frame:not(.desktop-app-window) .has-custom-title {
  grid-template-columns: minmax(90px, min(25%, 230px)) minmax(0, 1fr) auto;
}
@media (pointer: coarse) {
  .desktop-app-mobile-control {
    min-width: var(--control-size-touch);
    min-height: var(--control-size-touch);
  }
}
@media (max-width: 767px) {
  .meowv-os-window-frame:not(.desktop-app-window) .has-custom-title {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .meowv-os-window-frame:not(.desktop-app-window) .has-custom-title > [data-custom-window-title] {
    grid-column: 1;
  }
  .meowv-os-window-frame:not(.desktop-app-window) .has-custom-title > .col-start-3 {
    grid-column: 2;
  }
  .meowv-os-window-frame:not(.desktop-app-window) .has-custom-title [data-window-mobile-minimize] {
    flex-shrink: 0;
  }
}
</style>
