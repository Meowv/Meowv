<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import DesktopIcon from '../desktop/DesktopIcon.vue'

/**
 * Expanded folder view.
 *
 * Visual values from `tokens.md` §4 / `Desktop.tsx:2381-2398`: 40% black scrim with an 8px blur,
 * `max-h-[75vh]` panel at `rounded-[2.5rem]` with a 12% white fill, and a 90px auto-fit grid.
 *
 * Two behaviours matter beyond looks:
 *   • The scrim carries `data-folder-dropout`, so dragging a child out of the panel onto it is a
 *     real drop target that the drag engine recognises (matching the original's
 *     `FOLDER_DROP_OUT_ID`).
 *   • The title is editable in place, because renaming from the folder view is the shortest path
 *     and the original exposed it the same way.
 */

const props = defineProps<{
  folder: DesktopItem
  draggingId?: string | null
  targetId?: string | null
  mergeTargetId?: string | null
  faviconBaseUrl?: string
  selectedId?: string | null
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'activate', item: DesktopItem): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
  (event: 'pointerdown', payload: { event: PointerEvent; item: DesktopItem }): void
  (event: 'rename', title: string): void
}>()

const surface = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
let trigger: HTMLElement | null = null
let triggerRect: DOMRect | null = null
let closing = false

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Transform that places the panel over the folder icon it came from. */
function collapsedTransform(): string {
  const target = panel.value?.getBoundingClientRect()
  if (!target) return 'scale(0.95)'
  if (!triggerRect) return 'scale(0.95)'
  const dx = triggerRect.left + triggerRect.width / 2 - (target.left + target.width / 2)
  const dy = triggerRect.top + triggerRect.height / 2 - (target.top + target.height / 2)
  const scale = Math.min(0.6, Math.max(0.12, triggerRect.width / target.width))
  return `translate(${dx}px, ${dy}px) scale(${scale})`
}

onMounted(() => {
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  triggerRect = trigger?.getBoundingClientRect() ?? null
  surface.value?.focus({ preventScroll: true })
  const element = panel.value
  if (!element || prefersReducedMotion() || typeof element.animate !== 'function') return
  element.animate(
    [{ transform: collapsedTransform(), opacity: 0.65 }, { transform: 'none', opacity: 1 }],
    { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  )
})

/** Reverse the expand animation before unmounting. */
function requestClose(): void {
  if (closing) return
  const element = panel.value
  if (!element || prefersReducedMotion() || typeof element.animate !== 'function') {
    emit('close')
    return
  }
  closing = true
  const animation = element.animate(
    [{ transform: 'none', opacity: 1 }, { transform: collapsedTransform(), opacity: 0.6 }],
    { duration: 160, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
  )
  void animation.finished.then(() => emit('close'), () => emit('close'))
}
onBeforeUnmount(() => {
  if (surface.value?.contains(document.activeElement) && trigger?.isConnected) {
    trigger.focus({ preventScroll: true })
  }
})

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  event.preventDefault()
  if (renaming.value) renaming.value = false
  else requestClose()
}

const renaming = ref(false)
const draftTitle = ref(props.folder.title)
const titleInput = ref<HTMLInputElement | null>(null)

const children = computed(() => props.folder.children ?? [])

function startRename(): void {
  draftTitle.value = props.folder.title
  renaming.value = true
  void nextTick(() => {
    titleInput.value?.focus()
    titleInput.value?.select()
  })
}

function commitRename(): void {
  const next = draftTitle.value.trim()
  renaming.value = false
  if (next !== '' && next !== props.folder.title) emit('rename', next)
}

</script>

<template>
  <div
    class="fixed inset-0 z-50 animate-fadeIn bg-black/40 p-4 backdrop-blur-lg sm:p-12"
    ref="surface"
    tabindex="-1"
    data-folder-dropout
    @keydown="onKeydown"
    role="dialog"
    aria-modal="true"
    :aria-label="folder.title"
    @click.self="requestClose()"
  >
    <div class="flex h-full w-full items-center justify-center" @click.self="emit('close')">
      <div
        ref="panel"
        class="flex max-h-[75vh] w-full max-w-[960px] flex-col rounded-[var(--radius-folder)] border border-white/20 bg-white/[0.12] shadow-2xl backdrop-blur-3xl"
        data-folder-panel
        @click.stop
      >
        <div class="flex items-center gap-3 px-6 pt-6 sm:px-10 sm:pt-8">
          <input
            v-if="renaming"
            ref="titleInput"
            v-model="draftTitle"
            type="text"
            class="w-full max-w-[420px] rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-2xl font-bold tracking-wide text-white focus:border-white/50 focus:outline-none sm:text-3xl"
            @blur="commitRename"
            @keydown.enter.prevent="commitRename"
            @keydown.esc.prevent="renaming = false"
          />
          <h2
            v-else
            class="cursor-text break-words text-2xl font-bold tracking-wide text-white drop-shadow-lg sm:text-3xl"
            :title="t('desktop.editItem')"
            @dblclick="startRename"
          >
            {{ folder.title }}
          </h2>

          <button
            type="button"
            class="ml-auto flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white/60 transition-colors hover:bg-black/60 hover:text-white"
            :aria-label="t('common.close')"
            @click="requestClose()"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="overflow-y-auto px-1 py-6 window-content sm:px-6 sm:py-10 md:px-10 lg:px-14">
          <div
            v-if="children.length > 0"
            class="mx-auto grid max-w-[900px] justify-items-center gap-x-6 gap-y-6"
            style="grid-template-columns: repeat(auto-fit, 90px)"
          >
            <div
              v-for="child in children"
              :key="child.id"
              class="border-0 bg-transparent p-0 focus:outline-none"
              @pointerdown="emit('pointerdown', { event: $event, item: child })"
            >
              <DesktopIcon
                :item="child"
                :is-dragging="draggingId === child.id"
                :is-drop-target="targetId === child.id"
                :is-merge-armed="mergeTargetId === child.id"
                :is-selected="selectedId === child.id"
                :favicon-base-url="faviconBaseUrl"
                @activate="emit('activate', $event)"
                @context="emit('context', $event)"
              />
            </div>
          </div>

          <p v-else class="py-10 text-center text-[13px] text-white/40">{{ t('desktop.folderEmpty') }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
