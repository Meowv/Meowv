<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { DesktopItem } from '@/domain/desktop'
import { clearPointerFocus, markPointerFocus, restorePopupFocus } from '@/shared/windows/popupFocus'
import { clampPopupRect } from '@/shared/composables/usePopupDrag'
import { centredRect, type WindowRect } from '@/shared/windows/geometry'
import WindowFrame from '@/app/windows/WindowFrame.vue'
import DesktopIcon from './DesktopIcon.vue'
import DesktopRenameInput from './DesktopRenameInput.vue'

const props = defineProps<{
  folder: DesktopItem
  draggingId?: string | null
  targetId?: string | null
  keyboardDragging?: boolean
  renamingId?: string | null
  faviconBaseUrl?: string
  origin?: DOMRect | null
  trigger?: HTMLElement | null
  pointerOpened?: boolean
  canClose: () => boolean
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'activate', item: DesktopItem, trigger: HTMLElement, pointer: boolean): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
  (event: 'pointerdown', payload: { event: PointerEvent; item: DesktopItem }): void
  (event: 'rename', id: string, title: string | null): void
  (event: 'rename-child', id: string, title: string | null, restoreFocus: boolean): void
  (event: 'add', pointerTrigger?: HTMLElement): void
}>()

const surface = ref<HTMLElement | null>(null)
const backdrop = ref<HTMLElement | null>(null)
const frame = ref<InstanceType<typeof WindowFrame> | null>(null)
const wrapper = computed<HTMLElement | null>(() => frame.value?.$el instanceof HTMLElement ? frame.value.$el : null)
const viewport = ref(readViewport())
const rect = ref(defaultRect())
const fullscreen = ref(false)
let restoredRect: WindowRect | null = null
let positioned = false

function readViewport() {
  return { width: window.innerWidth, height: window.innerHeight }
}

function defaultRect(): WindowRect {
  const count = (props.folder.children?.length ?? 0) + 1
  const room = Math.max(0, viewport.value.width - 32)
  const width = Math.min(room, Math.max(280, Math.min(6, count) * 96 + 40))
  const columns = Math.max(1, Math.floor((width - 24 + 16) / 96))
  const rows = Math.ceil(count / columns)
  const height = Math.min(viewport.value.height - 32, 94 + 92 * rows, 570)
  return centredRect(width, height, viewport.value)
}

function changeRect(next: WindowRect): void {
  positioned = true
  rect.value = next
}

function fitRect(next: WindowRect): WindowRect {
  return clampPopupRect({
    ...next,
    width: Math.min(next.width, viewport.value.width - 32),
    height: Math.min(next.height, viewport.value.height - 32),
  }, viewport.value, 16)
}

function toggleFullscreen(): void {
  fullscreen.value = !fullscreen.value
  if (fullscreen.value) {
    restoredRect = { ...rect.value }
    rect.value = { x: 0, y: 0, ...viewport.value }
  } else {
    rect.value = restoredRect ? fitRect(restoredRect) : defaultRect()
    restoredRect = null
  }
}

function resizeViewport(): void {
  viewport.value = readViewport()
  rect.value = fullscreen.value ? { x: 0, y: 0, ...viewport.value }
    : positioned ? fitRect(rect.value) : defaultRect()
}

const closing = ref(false)
const renaming = ref(false)
const titleButton = ref<HTMLButtonElement | null>(null)
const children = computed(() => props.folder.children ?? [])
watch([() => children.value.length, () => props.draggingId], () => {
  if (!props.draggingId && !positioned && !fullscreen.value) rect.value = defaultRect()
})
const titleClasses = 'max-w-full truncate px-1 text-center text-[13px] leading-5 font-semibold text-white/70'
let panelMotion: Animation | undefined
let backdropMotion: Animation | undefined
let restoreTrigger = false
let keyboardNavigationUsed = false

const scroller = ref<HTMLElement | null>(null)
const scrollContent = ref<HTMLElement | null>(null)
const scrollMetrics = ref({ height: 0, contentHeight: 0, top: 0 })
const scrollbarInset = 10
let scrollObserver: ResizeObserver | undefined
let scrollbarDrag: { pointerId: number; offset: number } | null = null

const scrollbar = computed(() => {
  const { height, contentHeight, top } = scrollMetrics.value
  const maxScroll = Math.max(0, contentHeight - height)
  const trackHeight = Math.max(0, height - scrollbarInset * 2)
  const thumbHeight = maxScroll ? Math.min(trackHeight, Math.max(24, trackHeight * height / contentHeight)) : 0
  const travel = trackHeight - thumbHeight
  const offset = maxScroll ? Math.min(1, Math.max(0, top / maxScroll)) * travel : 0
  return { maxScroll, thumbHeight, travel, offset }
})

function updateScrollbar(): void {
  if (!scroller.value) return
  const { clientHeight, scrollHeight, scrollTop } = scroller.value
  scrollMetrics.value = { height: clientHeight, contentHeight: scrollHeight, top: scrollTop }
}

function scrollbarPosition(event: PointerEvent, track: HTMLElement): number {
  const rect = track.getBoundingClientRect()
  return (event.clientY - rect.top) * track.clientHeight / rect.height
}

function moveScrollbar(event: PointerEvent): void {
  const track = event.currentTarget
  if (!scrollbarDrag || event.pointerId !== scrollbarDrag.pointerId || !(track instanceof HTMLElement) || !scroller.value) return
  const { travel, maxScroll } = scrollbar.value
  if (travel <= 0) return
  scroller.value.scrollTop = (scrollbarPosition(event, track) - scrollbarDrag.offset) / travel * maxScroll
}

function startScrollbarDrag(event: PointerEvent): void {
  const track = event.currentTarget
  if (event.button !== 0 || !event.isPrimary || !(track instanceof HTMLElement)) return
  event.preventDefault()
  const { offset, thumbHeight } = scrollbar.value
  const y = scrollbarPosition(event, track)
  scrollbarDrag = { pointerId: event.pointerId, offset: event.target === track ? thumbHeight / 2 : y - offset }
  track.setPointerCapture(event.pointerId)
  moveScrollbar(event)
}

function stopScrollbarDrag(event: PointerEvent): void {
  if (scrollbarDrag?.pointerId === event.pointerId) scrollbarDrag = null
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

function collapsedTransform(box: DOMRect, target?: DOMRect | null): string {
  if (!target || !box.width) return 'scale(0.94)'
  const x = target.left + target.width / 2 - (box.left + box.width / 2)
  const y = target.top + target.height / 2 - (box.top + box.height / 2)
  const scale = Math.min(0.55, Math.max(0.1, target.width / box.width))
  return `translate(${x}px, ${y}px) scale(${scale})`
}

onMounted(() => {
  window.addEventListener('resize', resizeViewport)
  updateScrollbar()
  if (typeof ResizeObserver !== 'undefined' && scroller.value && scrollContent.value) {
    scrollObserver = new ResizeObserver(updateScrollbar)
    scrollObserver.observe(scroller.value)
    scrollObserver.observe(scrollContent.value)
  }
  document.addEventListener('keydown', onKeydown)
  surface.value?.focus({ preventScroll: true })
  const element = wrapper.value
  if (!element || reducedMotion() || typeof element.animate !== 'function') return
  panelMotion = element.animate(
    [{ transform: collapsedTransform(element.getBoundingClientRect(), props.origin), opacity: 0.4 }, { transform: 'none', opacity: 1 }],
    { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  )
  backdropMotion = backdrop.value?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 })
})

function requestClose(): boolean {
  if (closing.value || !props.canClose()) return false
  restoreTrigger = document.activeElement === document.body || Boolean(surface.value?.contains(document.activeElement))
  const element = wrapper.value
  if (!element || reducedMotion() || typeof element.animate !== 'function') {
    emit('close')
    return true
  }

  closing.value = true
  const { transform, opacity } = getComputedStyle(element)
  const backdropOpacity = backdrop.value ? getComputedStyle(backdrop.value).opacity : '1'
  panelMotion?.cancel()
  backdropMotion?.cancel()
  const triggerTile = props.trigger?.isConnected ? props.trigger.querySelector('[data-icon-tile]') ?? props.trigger : null
  const target = triggerTile?.getBoundingClientRect() ?? props.origin
  panelMotion = element.animate(
    [{ transform, opacity }, { transform: collapsedTransform(element.getBoundingClientRect(), target), opacity: 0 }],
    { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
  )
  backdropMotion = backdrop.value?.animate([{ opacity: backdropOpacity }, { opacity: 0 }], { duration: 200, fill: 'forwards' })
  void panelMotion.finished.then(() => emit('close'), () => {})
  return true
}

onBeforeUnmount(() => {
  window.removeEventListener('resize', resizeViewport)
  scrollObserver?.disconnect()
  document.removeEventListener('keydown', onKeydown)
  panelMotion?.cancel()
  backdropMotion?.cancel()
  if (restoreTrigger || surface.value?.contains(document.activeElement)) {
    restorePopupFocus(props.trigger, props.pointerOpened && !keyboardNavigationUsed)
  }
})

function trackKeyboardNavigation(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'Tab' || event.key.startsWith('Arrow') || event.key === 'F2' || event.key === ' ' || event.key === 'Enter') {
    keyboardNavigationUsed = true
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (props.keyboardDragging || event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  if (requestClose()) event.preventDefault()
}

function addLink(event: MouseEvent): void {
  const trigger = event.currentTarget
  emit('add', event.detail > 0 && trigger instanceof HTMLElement ? trigger : undefined)
}

function finishRename(title: string | null, restoreFocus: boolean): void {
  renaming.value = false
  emit('rename', props.folder.id, title)
  if (restoreFocus) void nextTick(() => titleButton.value?.focus({ preventScroll: true }))
}

function retainLeavingPosition(element: Element): void {
  if (!(element instanceof HTMLElement)) return
  element.style.left = `${element.offsetLeft}px`
  element.style.top = `${element.offsetTop}px`
}
</script>

<template>
  <div
    ref="surface"
    class="fixed inset-0 z-50 flex items-center justify-center p-4"
    tabindex="-1"
    data-folder-dropout
    @keydown.capture="trackKeyboardNavigation"
    @click.self="requestClose"
  >
    <div ref="backdrop" class="folder-backdrop pointer-events-none absolute inset-0" aria-hidden="true" />
    <WindowFrame
      ref="frame"
      window-id="folder"
      :title="folder.title"
      :close-label="t('common.close')"
      :fullscreen-label="t('window.fullscreen')"
      :rect="rect"
      :viewport="viewport"
      :fullscreen="fullscreen"
      :z="1"
      borderless
      :inert="closing ? '' : undefined"
      resizable
      custom-enter-animation
      @move="changeRect"
      @resize="changeRect"
      @toggle-fullscreen="toggleFullscreen"
      @close="requestClose"
    >
      <template #title>
        <DesktopRenameInput
          v-if="renaming"
          :title="folder.title"
          :label="t('desktop.rename')"
          :class="titleClasses"
          class="max-w-full"
          fit-content
          @finish="finishRename"
        />
        <span v-else class="block min-w-0">
          <button
            ref="titleButton"
            type="button"
            class="group mx-auto flex max-w-full items-center gap-1 rounded-sm focus-visible:outline-1 focus-visible:outline-white/60"
            :title="t('desktop.folderRenameHint')"
            @click="renaming = true"
            @keydown.f2.prevent="renaming = true"
          >
            <span :class="titleClasses">{{ folder.title }}</span>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-white/60 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true">
              <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            </svg>
          </button>
        </span>
      </template>

      <div class="folder-panel" data-folder-panel>
        <div
          ref="scroller"
          class="folder-scroller"
          :tabindex="scrollbar.maxScroll > 0 ? 0 : undefined"
          role="region"
          :aria-label="folder.title"
          data-folder-scroller
          @scroll.passive="updateScrollbar"
        >
          <div ref="scrollContent" class="folder-content"
            :class="{ 'folder-content--empty': !children.length }">
            <TransitionGroup
              tag="div"
              name="folder-item"
              :move-class="draggingId ? 'folder-item-static' : 'folder-item-move'"
              class="folder-grid relative grid justify-start"
              :data-drag-active="Boolean(draggingId) || undefined"
              data-drag-grid
              @before-leave="retainLeavingPosition"
            >
              <div
                v-for="child in children"
                :key="child.id"
                class="w-20"
                @pointerdown="!renaming && emit('pointerdown', { event: $event, item: child })"
              >
                <DesktopIcon
                  :item="child"
                  :renaming="renamingId === child.id"
                  :is-dragging="draggingId === child.id"
                  :is-drop-target="targetId === child.id"
                  :favicon-base-url="faviconBaseUrl"
                  @activate="(item, trigger, pointer) => emit('activate', item, trigger, pointer)"
                  @rename="(title, restore) => emit('rename-child', child.id, title, restore)"
                  @context="emit('context', $event)"
                />
              </div>

              <button
                key="folder-add"
                type="button"
                class="group flex w-20 flex-col items-center rounded-xl text-center focus-visible:outline-2 focus-visible:outline-white/70"
                :aria-label="t('desktop.addLink')"
                :title="t('desktop.addLink')"
                data-folder-add
                @click="addLink"
                @blur="clearPointerFocus"
                @keydown="clearPointerFocus"
                @pointerdown="markPointerFocus"
              >
                <span class="folder-add-tile flex size-14 items-center justify-center rounded-[var(--radius-icon)] text-white/80 md:size-[60px]">
                  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
                <span class="mt-1 text-[11px] leading-4 font-medium tracking-wide text-white/85">{{ t('desktop.add') }}</span>
              </button>
            </TransitionGroup>
          </div>
        </div>
        <div
          v-if="scrollbar.maxScroll > 0"
          class="folder-scrollbar"
          :style="{ insetBlock: scrollbarInset + 'px' }"
          data-folder-scrollbar
          aria-hidden="true"
          @pointerdown="startScrollbarDrag"
          @pointermove="moveScrollbar"
          @pointerup="stopScrollbarDrag"
          @pointercancel="stopScrollbarDrag"
          @lostpointercapture="stopScrollbarDrag"
        >
          <div class="folder-scrollbar-thumb" :style="{ top: scrollbar.offset + 'px', height: scrollbar.thumbHeight + 'px' }" />
        </div>
      </div>
    </WindowFrame>
  </div>
</template>

<style scoped>
.folder-backdrop {
  background: rgb(0 0 0 / 24%);
  backdrop-filter: blur(6px);
}

.folder-panel {
  position: relative;
  height: 100%;
  overflow: hidden;
}

.folder-scroller {
  height: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-width: none;
}

.folder-scroller::-webkit-scrollbar {
  display: none;
}

.folder-scroller:focus-visible {
  outline: 1px solid rgb(255 255 255 / 35%);
  outline-offset: -2px;
}

.folder-content {
  padding: 14px 12px 18px;
}

.folder-grid {
  grid-template-columns: repeat(auto-fill, 80px);
  gap: 16px;
}

.folder-content--empty .folder-grid {
  display: flex;
  justify-content: center;
}

.folder-scrollbar {
  position: absolute;
  inset-inline-end: 8px;
  width: 8px;
  border-radius: 999px;
  touch-action: none;
}

.folder-scrollbar::before,
.folder-scrollbar-thumb::before {
  position: absolute;
  inset: 0 2px;
  border-radius: inherit;
  content: '';
}

.folder-scrollbar::before {
  background: rgb(255 255 255 / 8%);
}

.folder-scrollbar-thumb {
  position: absolute;
  inset-inline: 0;
  border-radius: inherit;
  cursor: grab;
}

.folder-scrollbar-thumb::before {
  background: rgb(255 255 255 / 44%);
}

.folder-scrollbar-thumb:hover::before,
.folder-scrollbar-thumb:active::before {
  background: rgb(255 255 255 / 65%);
}

.folder-scrollbar-thumb:active {
  cursor: grabbing;
}

@media (forced-colors: active) {
  .folder-scrollbar { forced-color-adjust: none; }
  .folder-scrollbar::before {
    background: Canvas;
    border: 1px solid CanvasText;
  }
  .folder-scrollbar-thumb::before,
  .folder-scrollbar-thumb:hover::before,
  .folder-scrollbar-thumb:active::before { background: CanvasText; }
}

[data-folder-add][data-pointer-focus]:focus-visible {
  outline-style: none;
}

@media (forced-colors: active), (prefers-contrast: more) {
  [data-folder-add]:focus-visible,
  [data-folder-add][data-pointer-focus]:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
}

.folder-add-tile {
  background: rgb(255 255 255 / 8%);
  transition: background-color var(--duration-fast), color var(--duration-fast);
}

.group:hover .folder-add-tile {
  background: rgb(255 255 255 / 14%);
  color: white;
}

.folder-item-move,
.folder-item-enter-active,
.folder-item-leave-active {
  transition: opacity 160ms var(--ease-out), transform 160ms var(--ease-out);
}

.folder-item-enter-from,
.folder-item-leave-to {
  opacity: 0;
  transform: scale(0.96);
}

.folder-item-leave-active {
  position: absolute;
  pointer-events: none;
}

[data-drag-active] .folder-item-enter-active,
[data-drag-active] .folder-item-leave-active {
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .folder-add-tile, .folder-item-move, .folder-item-enter-active, .folder-item-leave-active {
    transition: none;
  }
}
</style>
