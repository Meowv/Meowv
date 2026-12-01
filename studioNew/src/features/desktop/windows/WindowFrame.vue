<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { moveWindowRect, resizeWindowRect, type ResizeHandle, type Viewport, type WindowRect } from '@/shared/windows/geometry'
import { showNoteColorPicker } from '../widgets/stickyNoteUi'

/**
 * Floating window chrome.
 *
 * Reproduces the original's macOS-style frame: `bg-black/30 backdrop-blur-xl`, hairline border,
 * `rounded-[2rem]`, deep shadow, a 48/56px header with red/amber/green lights, drag by header, resize
 * from eight edges, and a fullscreen toggle that remembers the previous geometry.
 *
 * `body.window-dragging` / `window-resizing` are set while interacting so the cursor does not flicker
 * over child elements — the original used the same trick (`floating-window-dragging`).
 */

const props = defineProps<{
  title: string
  closeLabel: string
  fullscreenLabel: string
  rect: WindowRect
  fullscreen: boolean
  z: number
  viewport: Viewport
  /** Stable selector for tests and for window-focus bookkeeping. */
  windowId?: string
  /** Hidden light for dialogs that cannot be resized. */
  resizable?: boolean
  /** Sticky-note detail windows use the reference's coloured header instead of the glass one. */
  noteColor?: string
  colorLabel?: string
  /** Widget detail windows expose the reference header's Edit action. */
  showEdit?: boolean
  editLabel?: string
  /** Calendar / note / ranking modals use the reference's 35% glass fill. */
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

const style = computed(() => ({
  left: `${props.rect.x}px`,
  top: `${props.rect.y}px`,
  width: `${props.rect.width}px`,
  height: `${props.rect.height}px`,
  zIndex: props.z,
  ...(props.strongGlass ? { background: 'rgb(0 0 0 / 35%)' } : {}),
}))

let drag: { pointerId: number; startX: number; startY: number; origin: WindowRect } | null = null
let resize: { pointerId: number; handle: ResizeHandle; startX: number; startY: number; origin: WindowRect } | null = null

function beginDrag(event: PointerEvent): void {
  if (props.fullscreen || props.viewport.width < 640 || drag || resize) return
  if (event.button !== 0 || !event.isPrimary) return
  // Clicks on the traffic lights must not start a drag.
  if ((event.target as HTMLElement).closest('[data-no-drag]')) return

  drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, origin: { ...props.rect } }
  document.body.classList.add('window-dragging')
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

function onDragMove(event: PointerEvent): void {
  if (drag?.pointerId !== event.pointerId) return
  emit(
    'move',
    moveWindowRect(drag.origin, { dx: event.clientX - drag.startX, dy: event.clientY - drag.startY }, props.viewport),
  )
}

function endDrag(event?: PointerEvent): void {
  if (event && event.pointerId !== drag?.pointerId) return
  drag = null
  document.body.classList.remove('window-dragging')
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
}

function beginResize(event: PointerEvent, handle: ResizeHandle): void {
  if (props.fullscreen || props.resizable === false || drag || resize) return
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

function onWindowBlur(): void {
  endDrag()
  endResize()
}

onMounted(() => {
  window.addEventListener('blur', onWindowBlur)
})

onBeforeUnmount(() => {
  window.removeEventListener('blur', onWindowBlur)
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', endResize)
  window.removeEventListener('pointercancel', endResize)
  document.body.classList.remove('window-dragging', 'window-resizing')
})
</script>

<template>
  <div
    class="studio-window-frame animate-scaleIn pointer-events-auto fixed flex flex-col overflow-hidden border-0 sm:border"
    :class="fullscreen ? 'rounded-none' : 'rounded-[var(--radius-dialog)] md:rounded-[var(--radius-dialog-md)]'"
    :style="style"
    data-window-frame
    :data-window-id="windowId"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    @pointerdown="emit('focus')"
  >
    <!-- Header: drag handle + traffic lights -->
    <div
      class="grid h-12 shrink-0 touch-none select-none grid-cols-[1fr_auto_1fr] items-center px-3 md:h-14 md:px-5"
      data-window-header
      :class="[fullscreen ? '' : 'cursor-default', noteColor ? '' : 'border-b border-white/10 bg-white/[0.02]']"
      :style="noteHeaderBg ? { background: noteHeaderBg, borderBottom: '1px solid rgba(0,0,0,0.08)' } : undefined"
      @pointerdown="beginDrag"
    >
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
          :title="editLabel ?? 'Edit'"
          data-window-edit
          @click.stop="emit('edit')"
        >
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
          </svg>
          <span class="hidden sm:inline">{{ editLabel ?? 'Edit' }}</span>
        </button>
        <button
          v-if="noteColor"
          type="button"
          class="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-black/10"
          :aria-label="colorLabel ?? 'Color'"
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

    <div class="min-h-0 flex-1 overflow-hidden">
      <slot />
    </div>

    <!-- Resize handles -->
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
