<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { usePopupDrag, usePopupGeometry } from '@/shared/composables/usePopupDrag'
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow'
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
  canClose: () => boolean
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'activate', item: DesktopItem, trigger: HTMLElement): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
  (event: 'pointerdown', payload: { event: PointerEvent; item: DesktopItem }): void
  (event: 'rename', id: string, title: string | null): void
  (event: 'rename-child', id: string, title: string | null, restoreFocus: boolean): void
  (event: 'add'): void
}>()

const surface = ref<HTMLElement | null>(null)
const backdrop = ref<HTMLElement | null>(null)
const wrapper = ref<HTMLElement | null>(null)
const dragHandle = ref<HTMLElement | null>(null)
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(dragHandle)
const geometry = usePopupGeometry(wrapper)
const moved = ref(false)
const closing = ref(false)
const renaming = ref(false)
const titleButton = ref<HTMLButtonElement | null>(null)
const children = computed(() => props.folder.children ?? [])
const titleClasses = 'truncate px-1 text-left text-2xl leading-tight font-semibold tracking-wide text-white sm:text-[28px]'
let panelMotion: Animation | undefined
let backdropMotion: Animation | undefined
let restoreTrigger = false

const ICON_WIDTH = 80
const GAP = 20
const PADDING = 24
const columns = computed(() => {
  const available = geometry.viewport.value.width - 32 - PADDING * 2 - 2
  const fit = Math.max(1, Math.floor((available + GAP) / (ICON_WIDTH + GAP)))
  return Math.min(6, fit, children.value.length + 1)
})
const folderStyle = computed(() => ({
  width: `${Math.max(184, columns.value * ICON_WIDTH + (columns.value - 1) * GAP + PADDING * 2 + 2)}px`,
  '--folder-columns': columns.value,
  '--folder-gap': `${GAP}px`,
  '--folder-padding': `${PADDING}px`,
}))
const { onPointerDown } = usePopupDrag({
  handle: dragHandle,
  getRect: () => {
    const element = wrapper.value
    return element ? {
      x: element.offsetLeft, y: element.offsetTop,
      width: element.offsetWidth, height: element.offsetHeight,
    } : geometry.rect.value
  },
  setRect: (rect) => {
    geometry.rect.value = rect
    moved.value = true
  },
  viewport: geometry.viewport,
})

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
  document.removeEventListener('keydown', onKeydown)
  panelMotion?.cancel()
  backdropMotion?.cancel()
  if ((restoreTrigger || surface.value?.contains(document.activeElement)) && props.trigger?.isConnected) {
    props.trigger.focus({ preventScroll: true })
  }
})

function onKeydown(event: KeyboardEvent): void {
  if (props.keyboardDragging || event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  if (requestClose()) event.preventDefault()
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
    role="dialog"
    aria-modal="true"
    :aria-label="folder.title"
    @click.self="requestClose"
  >
    <div ref="backdrop" class="folder-backdrop pointer-events-none absolute inset-0" aria-hidden="true" />
    <div
      ref="wrapper"
      class="relative flex max-w-full flex-col"
      :style="[folderStyle, moved ? geometry.style.value : {}]"
      :inert="closing"
    >
      <div
        ref="dragHandle"
        class="relative isolate flex items-center overflow-hidden px-3 pb-3"
        data-popup-drag-handle
        @pointerdown.capture="clearGlow"
        @pointerdown="onPointerDown"
        @pointermove="moveGlow"
        @pointerleave="clearGlow"
      >
        <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
        <DesktopRenameInput
          v-if="renaming"
          :title="folder.title"
          :label="t('desktop.rename')"
          :class="titleClasses"
          class="max-w-full"
          fit-content
          @finish="finishRename"
        />
        <h2 v-else class="min-w-0">
          <button
            ref="titleButton"
            type="button"
            class="group flex max-w-full items-center gap-1 rounded-sm focus-visible:outline-1 focus-visible:outline-white/60"
            :title="t('desktop.folderRenameHint')"
            @click="renaming = true"
            @keydown.f2.prevent="renaming = true"
          >
            <span :class="titleClasses">{{ folder.title }}</span>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-white/60 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true">
              <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            </svg>
          </button>
        </h2>
      </div>

      <div class="folder-panel desktop-scrollbar flex w-full flex-col overflow-x-hidden overflow-y-auto" data-folder-panel>
        <TransitionGroup
          tag="div"
          name="folder-item"
          :move-class="draggingId ? 'folder-item-static' : 'folder-item-move'"
          class="folder-grid relative grid justify-center"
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
              @activate="(item, trigger) => emit('activate', item, trigger)"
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
            @click="emit('add')"
          >
            <span class="folder-add-tile flex size-14 items-center justify-center rounded-[var(--radius-icon)] text-white/55 md:size-[60px]">
              <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span class="mt-1 text-[11px] leading-4 font-medium tracking-wide text-white/65">{{ t('desktop.add') }}</span>
          </button>
        </TransitionGroup>
      </div>
    </div>
  </div>
</template>

<style scoped>
.folder-backdrop {
  background: rgb(0 0 0 / 24%);
  backdrop-filter: blur(6px);
}

.folder-panel {
  min-height: min(160px, 65dvh);
  max-height: 65dvh;
  justify-content: safe center;
  padding: var(--folder-padding) min(var(--folder-padding), 6vw);
  border: 1px solid var(--glass-border);
  border-radius: 28px;
  background: rgb(24 28 38 / 44%);
  backdrop-filter: blur(32px) saturate(140%);
  box-shadow: 0 16px 48px rgb(0 0 0 / 18%), inset 0 1px 0 rgb(255 255 255 / 6%);
}

.folder-grid {
  grid-template-columns: repeat(var(--folder-columns), minmax(0, 80px));
  gap: var(--folder-gap);
}

.folder-add-tile {
  border: 1px solid var(--glass-border);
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
