<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { moveWindowRect, resizeWindowRect, type ResizeHandle, type Viewport, type WindowRect } from '@/shared/windows/geometry'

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
}>()

const emit = defineEmits<{
  (event: 'move', rect: WindowRect): void
  (event: 'resize', rect: WindowRect): void
  (event: 'close'): void
  (event: 'focus'): void
  (event: 'toggle-fullscreen'): void
}>()

const style = computed(() => ({
  left: `${props.rect.x}px`,
  top: `${props.rect.y}px`,
  width: `${props.rect.width}px`,
  height: `${props.rect.height}px`,
  zIndex: props.z,
}))

let drag: { pointerId: number; startX: number; startY: number; origin: WindowRect } | null = null
let resize: { pointerId: number; handle: ResizeHandle; startX: number; startY: number; origin: WindowRect } | null = null

function beginDrag(event: PointerEvent): void {
  if (props.fullscreen || props.resizable === false || drag || resize) return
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
    class="pointer-events-auto fixed flex flex-col overflow-hidden border border-white/10 bg-black/30 shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl"
    :class="fullscreen ? 'rounded-none' : 'rounded-[1.5rem] md:rounded-[2rem]'"
    :style="style"
    data-window-frame
    :data-window-id="windowId"
    tabindex="-1"
    role="dialog"
    aria-modal="false"
    :aria-label="title"
    @pointerdown="emit('focus')"
  >
    <!-- Header: drag handle + traffic lights -->
    <div
      class="flex h-12 shrink-0 touch-none select-none items-center border-b border-white/10 bg-white/[0.02] px-3 md:h-14 md:px-5"
      data-window-header
      :class="fullscreen ? '' : 'cursor-default'"
      @pointerdown="beginDrag"
    >
      <div class="flex items-center gap-2.5" data-no-drag>
        <button
          type="button"
          class="h-3.5 w-3.5 rounded-full border border-black/20 bg-[#ff5f56] transition-opacity hover:opacity-80"
          :aria-label="closeLabel"
          data-window-close
          @click.stop="emit('close')"
        />
        <span class="h-3.5 w-3.5 rounded-full border border-black/20 bg-[#ffbd2e]/80" aria-hidden="true" />
        <button
          v-if="resizable !== false"
          type="button"
          class="h-3.5 w-3.5 rounded-full border border-black/20 bg-[#27c93f] transition-opacity hover:opacity-80"
          :aria-label="fullscreenLabel"
          data-window-fullscreen
          @click.stop="emit('toggle-fullscreen')"
        />
        <span v-else class="h-3.5 w-3.5 rounded-full border border-black/20 bg-[#27c93f]/50" aria-hidden="true" />
      </div>

      <span class="pointer-events-none ml-4 flex-1 truncate text-[13px] font-medium text-white/70">{{ title }}</span>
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
