<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import DesktopIcon from '../desktop/DesktopIcon.vue'
import { computeDockLayout, type DockLayout } from '../engine/gridMetrics'

/**
 * Dock.
 *
 * Visual values from `tokens.md` §4: `bg-[#f5f5f5]/[0.12] backdrop-blur-xl border
 * border-white/[0.15] rounded-[22px] md:rounded-[26px]` with the two-layer shadow, sitting
 * `bottom-3 md:bottom-5` centred, capped at `100vw - 32px`.
 *
 * Sizing follows the original `dockAdaptive` memo: shrink icons down to 42px, then scroll. That
 * logic lives in `engine/gridMetrics.ts` so it can be tested without a browser.
 */

const props = withDefaults(
  defineProps<{
    items: DesktopItem[]
    addLabel: string
    draggingId?: string | null
    targetId?: string | null
    mergeTargetId?: string | null
    faviconBaseUrl?: string
    /** Shows the trailing "+" affordance that opens the add menu. */
    showAdd?: boolean
    selectedId?: string | null
  }>(),
  { draggingId: null, targetId: null, mergeTargetId: null, faviconBaseUrl: '', showAdd: true, selectedId: null },
)

const emit = defineEmits<{
  (event: 'activate', item: DesktopItem): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
  (event: 'add', payload: { x: number; y: number }): void
  (event: 'pointerdown', payload: { event: PointerEvent; item: DesktopItem }): void
}>()

const viewportWidth = ref(typeof window === 'undefined' ? 0 : window.innerWidth)

const layout = computed<DockLayout>(() =>
  computeDockLayout({
    itemCount: props.items.length + (props.showAdd ? 1 : 0),
    containerWidth: viewportWidth.value,
    fallbackWidth: 1280,
  }),
)

const innerStyle = computed(() => {
  if (!layout.value.useAdaptive) return undefined
  return {
    gap: `${layout.value.gap}px`,
    paddingLeft: `${layout.value.paddingX}px`,
    paddingRight: `${layout.value.paddingX}px`,
    paddingTop: `${layout.value.paddingY}px`,
    paddingBottom: `${layout.value.paddingY}px`,
  }
})

const containerClasses = computed(() => [
  'flex items-center rounded-[22px] border border-white/[0.15] bg-[#f5f5f5]/[0.12] backdrop-blur-xl',
  'shadow-[0_2px_30px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.08)] md:rounded-[26px]',
  layout.value.scrollable
    ? 'gap-5 overflow-x-auto px-5 py-2.5 no-scrollbar'
    : layout.value.useAdaptive
      ? ''
      : 'gap-5 px-5 py-2.5 md:gap-6 md:px-7 md:py-3',
])

function measure(): void {
  viewportWidth.value = window.innerWidth
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
})
onBeforeUnmount(() => window.removeEventListener('resize', measure))

function onWheel(event: WheelEvent): void {
  // Horizontal scroll for an overflowing dock, as in the original.
  if (!layout.value.scrollable || event.deltaY === 0) return
  const target = event.currentTarget as HTMLElement
  target.scrollLeft += event.deltaY
}

function openAdd(event: MouseEvent): void {
  emit('add', { x: event.clientX, y: event.clientY })
}
</script>

<template>
  <div
    class="absolute bottom-3 left-1/2 z-30 -translate-x-1/2 md:bottom-5"
    :style="{ maxWidth: 'calc(100vw - 32px)' }"
    data-dock
  >
    <div :class="containerClasses" :style="innerStyle" @wheel="onWheel">
      <!-- DesktopIcon is itself a button: wrapping it in another button produces invalid nested
           buttons and breaks both pointer semantics and test selectors. -->
      <div
        v-for="item in items"
        :key="item.id"
        class="border-0 bg-transparent p-0"
        @pointerdown="emit('pointerdown', { event: $event, item })"
      >
        <DesktopIcon
          :item="item"
          is-dock
          :icon-size="layout.iconSize || undefined"
          :is-dragging="draggingId === item.id"
          :is-drop-target="targetId === item.id"
          :is-merge-armed="mergeTargetId === item.id"
          :is-selected="selectedId === item.id"
          :favicon-base-url="faviconBaseUrl"
          @activate="emit('activate', $event)"
          @context="emit('context', $event)"
        />
      </div>

      <button
        v-if="showAdd"
        type="button"
        class="flex items-center justify-center rounded-[14px] border-2 border-dashed border-white/15 bg-white/[0.06] text-white/40 transition-all hover:scale-105 hover:border-white/30 hover:bg-white/10 hover:text-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        :style="layout.iconSize ? { width: `${layout.iconSize}px`, height: `${layout.iconSize}px` } : undefined"
        :class="layout.iconSize ? '' : 'h-[44px] w-[44px] md:h-[46px] md:w-[46px]'"
        :aria-label="addLabel"
        @click="openAdd"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  </div>
</template>
