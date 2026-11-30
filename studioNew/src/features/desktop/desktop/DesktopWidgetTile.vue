<script setup lang="ts">
import { computed } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { WIDGET_SIZE_MAP } from '@/types/desktop'
import { desktopItemTitle } from '../utils/itemTitle'
import { useSettingsStore } from '../stores/settings'

/**
 * Widget frame.
 *
 * Owns the grid footprint, the glass shell and the drop affordances; the body is supplied by the
 * caller as a slot so this component never needs to know which of the 15 widgets it is holding.
 *
 * Values from `DesktopWidget.tsx:106-121` / `tokens.md` §4:
 * `rounded-[20px] border border-white/[0.15] shadow-[0_4px_24px_rgba(0,0,0,0.3)] bg-black/30
 * backdrop-blur-2xl isolate`.
 */

const props = withDefaults(
  defineProps<{
    item: DesktopItem
    isDragging?: boolean
    isDropTarget?: boolean
    isMergeArmed?: boolean
    isSelected?: boolean
  }>(),
  { isDragging: false, isDropTarget: false, isMergeArmed: false, isSelected: false },
)

const emit = defineEmits<{
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
}>()

/**
 * Span classes must be literal strings: Tailwind's scanner cannot see a template-built class name, so a
 * computed `col-span-${n}` would silently produce no CSS.
 */
const SPAN_CLASS: Record<string, string> = {
  small: 'col-span-2 row-span-1',
  medium: 'col-span-2 row-span-2',
  large: 'col-span-4 row-span-2',
  tall: 'col-span-2 row-span-4',
  xlarge: 'col-span-4 row-span-4',
}

const settings = useSettingsStore()
const label = computed(() => desktopItemTitle(props.item, settings.t))
const size = computed(() => props.item.widgetSize ?? 'medium')
const span = computed(() => SPAN_CLASS[size.value] ?? SPAN_CLASS.medium)
const dimensions = computed(() => WIDGET_SIZE_MAP[size.value])

/** Opacity applies to the glass background only, so text stays readable at low values. */
const backgroundAlpha = computed(() => {
  const opacity = props.item.widgetOpacity
  if (typeof opacity !== 'number' || Number.isNaN(opacity)) return 0.3
  const clamped = Math.min(100, Math.max(0, opacity))
  return 0.3 * (clamped / 100)
})

function onContextMenu(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  emit('context', { item: props.item, x: event.clientX, y: event.clientY })
}
</script>

<template>
  <div
    class="relative isolate cursor-default touch-none overflow-hidden rounded-[var(--radius-widget)] border border-white/[0.15] shadow-[0_4px_24px_rgba(0,0,0,0.3)] backdrop-blur-2xl transition-[transform,scale,box-shadow,opacity] duration-200 ease-out will-change-transform"
    :class="[
      span,
      isDropTarget ? 'ring-1 ring-white/35' : '',
      isSelected && !isDragging && !isDropTarget ? 'ring-1 ring-[#72d565]/70' : '',
      isDragging ? 'opacity-30' : isDropTarget ? '' : 'hover:scale-[1.02] active:scale-[0.985]',
    ]"
    :style="{ backgroundColor: `rgba(0, 0, 0, ${backgroundAlpha})` }"
    :data-item-id="item.id"
    :data-widget="item.widgetType"
    :data-dragging="isDragging ? 'true' : undefined"
    :aria-grabbed="isDragging"
    :aria-label="label"
    :title="`${label} · ${dimensions.cols}×${dimensions.rows}`"
    @contextmenu="onContextMenu"
    @dragstart.prevent
  >
    <slot />

    <span
      v-if="isMergeArmed"
      class="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/15 text-[26px] font-light text-white/90"
    >
      +
    </span>
  </div>
</template>
