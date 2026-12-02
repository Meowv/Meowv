<script setup lang="ts">
import { defaultT } from '@/features/desktop/i18n/messages'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { clampWindowRect, resizeWindowRect, type ResizeHandle, type Viewport, type WindowRect } from '@/shared/windows/geometry'
import { clampPopupRect, usePopupDrag } from '@/shared/composables/usePopupDrag'
import { showNoteColorPicker } from '../widgets/stickyNoteUi'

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
  title: string
  closeLabel: string
  fullscreenLabel: string
  rect: WindowRect
  fullscreen: boolean
  z: number
  viewport: Viewport
  /** 稳定的选择器，供测试与窗口聚焦记账使用。 */
  windowId?: string
  /** 不可缩放对话框的隐藏指示灯。 */
  resizable?: boolean
  /** 高度随内容变化，保持矩形中心和可用高度上限。 */
  contentSized?: boolean
  /** 便签详情窗口使用参考实现的彩色标题栏，而非玻璃标题栏。 */
  noteColor?: string
  colorLabel?: string
  /** 组件详情窗口提供参考标题栏中的编辑操作。 */
  showEdit?: boolean
  editLabel?: string
  /** 日历 / 便签 / 榜单弹窗使用参考实现的 35% 玻璃填充。 */
  strongGlass?: boolean
}>()

const NOTE_HEADER: Record<string, string> = {
  yellow: '#F9E547', pink: '#F48FB1', green: '#81C784',
  blue: '#64B5F6', purple: '#BA68C8', orange: '#FFB74D',
}
const noteHeaderBg = computed(() => props.noteColor ? (NOTE_HEADER[props.noteColor] ?? NOTE_HEADER.yellow) : undefined)

const emit = defineEmits<{
  (event: 'move', rect: WindowRect): void
  (event: 'resize', rect: WindowRect): void
  (event: 'close'): void
  (event: 'focus'): void
  (event: 'toggle-fullscreen'): void
  (event: 'edit'): void
}>()

const contentSized = computed(() => props.contentSized && !props.fullscreen)
const style = computed(() => ({
  left: `${props.rect.x}px`,
  top: `${props.rect.y + (contentSized.value ? props.rect.height / 2 : 0)}px`,
  width: `${props.rect.width}px`,
  height: contentSized.value ? 'auto' : `${props.rect.height}px`,
  maxHeight: contentSized.value ? `${props.rect.height}px` : undefined,
  translate: contentSized.value ? '0 -50%' : undefined,
  zIndex: props.z,
  ...(props.strongGlass ? { background: 'var(--desktop-glass-strong-bg, rgb(0 0 0 / 35%))' } : {}),
}))

const headerRef = ref<HTMLElement | null>(null)
const headerGlowRef = ref<HTMLElement | null>(null)
let headerGlowFrame: number | null = null
let pointerX = 0
let allowHeaderGlow: MediaQueryList | undefined
let resize: { pointerId: number; handle: ResizeHandle; startX: number; startY: number; origin: WindowRect } | null = null

// 与其他弹框共用标题栏拖拽：全屏或窄屏时禁用，缩放期间也不允许拖动。
const { isDragging, onPointerDown: onDragPointerDown, stop: stopDrag } = usePopupDrag({
  handle: headerRef,
  getRect: () => ({ ...props.rect }),
  setRect: (rect) => emit('move', rect),
  viewport: computed(() => props.viewport),
  clamp: (rect, viewport) => contentSized.value
    ? clampPopupRect(rect, viewport)
    : clampWindowRect(rect, viewport),
  disabled: () => props.fullscreen || props.viewport.width < 640 || resize !== null,
})

function beginResize(event: PointerEvent, handle: ResizeHandle): void {
  if (props.fullscreen || props.resizable === false || isDragging.value || resize) return
  if (event.button !== 0 || !event.isPrimary) return
  event.stopPropagation()

  resize = { pointerId: event.pointerId, handle, startX: event.clientX, startY: event.clientY, origin: { ...props.rect } }
  document.body.classList.add('window-resizing')
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', endResize)
  window.addEventListener('pointercancel', endResize)
}

function onResizeMove(event: PointerEvent): void {
  if (resize?.pointerId !== event.pointerId) return
  emit(
    'resize',
    resizeWindowRect(
      resize.origin,
      resize.handle,
      { dx: event.clientX - resize.startX, dy: event.clientY - resize.startY },
      props.viewport,
    ),
  )
}

function endResize(event?: PointerEvent): void {
  if (event && event.pointerId !== resize?.pointerId) return
  resize = null
  document.body.classList.remove('window-resizing')
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', endResize)
  window.removeEventListener('pointercancel', endResize)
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
]

function moveHeaderGlow(event: PointerEvent): void {
  if (event.pointerType !== 'mouse' || event.buttons !== 0 || !allowHeaderGlow?.matches || !headerGlowRef.value) return
  pointerX = event.clientX
  if (headerGlowFrame !== null) return
  headerGlowFrame = requestAnimationFrame(() => {
    headerGlowFrame = null
    const header = headerRef.value
    const glow = headerGlowRef.value
    if (!header || !glow) return
    const x = pointerX - header.getBoundingClientRect().left
    glow.style.transform = `translateX(${x}px)`
    glow.setAttribute('data-active', '')
  })
}

function clearHeaderGlow(): void {
  if (headerGlowFrame !== null) {
    cancelAnimationFrame(headerGlowFrame)
    headerGlowFrame = null
  }
  headerGlowRef.value?.removeAttribute('data-active')
}

function onHeaderPointerDown(event: PointerEvent): void {
  clearHeaderGlow()
  onDragPointerDown(event)
}

function onWindowBlur(): void {
  clearHeaderGlow()
  stopDrag()
  endResize()
}

onMounted(() => {
  allowHeaderGlow = window.matchMedia?.('(any-hover: hover) and (prefers-reduced-motion: no-preference)')
  allowHeaderGlow?.addEventListener('change', clearHeaderGlow)
  window.addEventListener('blur', onWindowBlur)
})

onBeforeUnmount(() => {
  allowHeaderGlow?.removeEventListener('change', clearHeaderGlow)
  clearHeaderGlow()
  window.removeEventListener('blur', onWindowBlur)
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', endResize)
  window.removeEventListener('pointercancel', endResize)
  document.body.classList.remove('window-resizing')
})
</script>

<template>
  <div
    class="studio-window-frame animate-scaleIn pointer-events-auto fixed flex flex-col overflow-hidden border-0 sm:border"
    :class="[
      fullscreen ? 'rounded-none' : 'rounded-[var(--radius-dialog)] md:rounded-[var(--radius-dialog-md)]',
      !fullscreen && !noteColor ? 'desktop-glass-light' : '',
    ]"
    :style="style"
    data-window-frame
    :data-window-id="windowId"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    @pointerdown="emit('focus')"
  >
    <!-- 标题栏：拖动区 + 红黄绿灯 -->
    <div
      ref="headerRef"
      class="relative isolate grid h-12 shrink-0 touch-none select-none grid-cols-[1fr_auto_1fr] items-center overflow-hidden px-3 md:h-14 md:px-5"
      data-window-header
      data-popup-drag-handle
      :class="noteColor ? '' : 'border-b border-white/10 bg-white/[0.02]'"
      :style="noteHeaderBg ? { background: noteHeaderBg, borderBottom: '1px solid rgba(0,0,0,0.08)' } : undefined"
      @pointerdown="onHeaderPointerDown"
      @pointermove="moveHeaderGlow"
      @pointerleave="clearHeaderGlow"
    >
      <span v-if="!fullscreen && !noteColor" ref="headerGlowRef" class="desktop-window-glow" aria-hidden="true" />
      <div class="hidden items-center gap-2.5 md:flex" data-no-drag>
        <button
          type="button"
          class="group flex h-3.5 w-3.5 items-center justify-center rounded-full border border-black/20 bg-[#ff5f56] transition-opacity hover:opacity-80"
          :aria-label="closeLabel"
          data-window-close
          @click.stop="emit('close')"
        >
          <svg class="h-2 w-2 text-red-900 opacity-0 transition-opacity group-hover:opacity-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        <span class="group flex h-3.5 w-3.5 items-center justify-center rounded-full border border-black/20 bg-[#ffbd2e]/80" aria-hidden="true">
          <svg class="h-2 w-2 text-yellow-900 opacity-0 transition-opacity group-hover:opacity-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M5 12h14" />
          </svg>
        </span>
        <button
          v-if="resizable !== false"
          type="button"
          class="group flex h-3.5 w-3.5 items-center justify-center rounded-full border border-black/20 bg-[#27c93f] transition-opacity hover:opacity-80"
          :aria-label="fullscreenLabel"
          data-window-fullscreen
          @click.stop="emit('toggle-fullscreen')"
        >
          <svg class="h-2 w-2 text-green-900 opacity-0 transition-opacity group-hover:opacity-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </button>
        <span v-else class="h-3.5 w-3.5 rounded-full border border-black/20 bg-[#27c93f]/50" aria-hidden="true" />
      </div>

      <span
        class="pointer-events-none col-start-2 truncate px-3 text-center text-[13px] font-semibold"
        :class="noteColor ? '' : 'text-white/70'"
        :style="noteColor ? { color: 'rgba(0,0,0,0.5)' } : undefined"
      >
        {{ title }}
      </span>

      <div class="col-start-3 flex items-center justify-end gap-2" data-no-drag>
        <button
          v-if="showEdit"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.08] px-2.5 text-[12px] font-semibold text-white/55 transition-colors hover:bg-white/15 hover:text-white/85"
          :title="editLabel ?? defaultT('common.edit')"
          data-window-edit
          @click.stop="emit('edit')"
        >
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
          </svg>
          <span class="hidden sm:inline">{{ editLabel ?? defaultT('common.edit') }}</span>
        </button>
        <button
          v-if="noteColor"
          type="button"
          class="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-black/10"
          :aria-label="colorLabel ?? defaultT('common.color')"
          data-note-color-toggle
          @click.stop="showNoteColorPicker = !showNoteColorPicker"
        >
          <span class="h-4 w-4 rounded-full border-2 border-white shadow-sm" :style="{ background: NOTE_HEADER[noteColor] ?? NOTE_HEADER.yellow }" />
        </button>
        <button
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg md:hidden"
          :class="noteColor ? 'bg-black/10 text-black/50' : 'bg-white/10 text-white/70 transition-colors hover:bg-white/20 hover:text-white'"
          :aria-label="closeLabel"
          data-window-mobile-close
          @click.stop="emit('close')"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1" :class="contentSized ? 'overflow-y-auto' : 'overflow-hidden'">
      <slot />
    </div>

    <!-- 缩放手柄 -->
    <template v-if="!fullscreen && resizable !== false">
      <span
        v-for="entry in HANDLES"
        :key="entry.handle"
        class="absolute touch-none"
        :data-window-resize="entry.handle"
        :class="entry.class"
        @pointerdown="beginResize($event, entry.handle)"
      />
    </template>
  </div>
</template>
