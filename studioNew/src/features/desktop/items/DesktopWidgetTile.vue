<script setup lang="ts">
import { computed } from 'vue'
import type { DesktopItem } from '@/domain/desktop'
import { WIDGET_SIZE_MAP } from '@/domain/desktop'
import { desktopItemTitle } from './itemTitle'
import { getWidgetDefinition } from '@/features/widgets'
import { usePreferencesStore } from '@/features/preferences'

/**
 * 组件外框。
 *
 * 负责网格占位、玻璃外壳与放置提示；内容由调用方插槽提供，
 * 因此本组件无需知道承载的是 15 个组件中的哪一个。
 * 数值取自 `DesktopWidget.tsx:106-121` / `tokens.md` §4：
 * `rounded-[20px] border border-white/[0.15] shadow-[0_4px_24px_rgba(0,0,0,0.3)] bg-black/30
 * backdrop-blur-2xl isolate`。
 */

const props = withDefaults(
  defineProps<{
    item: DesktopItem
    preview?: boolean
    isDragging?: boolean
    isDropTarget?: boolean
  }>(),
  { isDragging: false, isDropTarget: false },
)

const emit = defineEmits<{
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
}>()

/**
 * 跨列/跨行类名必须是字面量：Tailwind 扫描器看不到模板拼出的类名，
 * 计算得到的 `col-span-${n}` 会静默失去对应 CSS。
 */
const SPAN_CLASS: Record<string, string> = {
  small: 'col-span-2 row-span-1',
  medium: 'col-span-2 row-span-2',
  large: 'col-span-4 row-span-2',
  tall: 'col-span-2 row-span-4',
  xlarge: 'col-span-4 row-span-4',
}

const settings = usePreferencesStore()
const label = computed(() => desktopItemTitle(props.item, settings.t))
const size = computed(() => props.item.widgetSize ?? 'medium')
const span = computed(() => SPAN_CLASS[size.value] ?? SPAN_CLASS.medium)
const material = computed(() => getWidgetDefinition(props.item.widgetType)?.layout.material ?? 'neutral')
const dimensions = computed(() => WIDGET_SIZE_MAP[size.value])

/** 透明度只作用于玻璃背景，低值时文字仍然清晰。 */
const backgroundAlpha = computed(() => {
  const opacity = props.item.widgetOpacity
  if (typeof opacity !== 'number' || Number.isNaN(opacity)) return 1
  const clamped = Math.min(100, Math.max(0, opacity))
  return clamped / 100
})

function onContextMenu(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  emit('context', { item: props.item, x: event.clientX, y: event.clientY })
}
</script>

<template>
  <div
    class="desktop-widget-material relative isolate cursor-default overflow-hidden rounded-[var(--radius-widget)] transition-[transform,scale,box-shadow,opacity] duration-200 ease-out will-change-transform"
    :class="[
      preview ? '' : span,
      isDropTarget ? 'ring-1 ring-white/35' : '',
      isDragging ? 'opacity-30' : isDropTarget || preview ? '' : 'hover:scale-[1.02] active:scale-[0.985]',
    ]"
    :style="{ '--widget-fill-opacity': backgroundAlpha }"
    :data-widget-material="material"
    :data-item-id="preview ? undefined : item.id"
    :data-widget="preview ? undefined : item.widgetType"
    :data-dragging="isDragging ? 'true' : undefined"
    :aria-grabbed="isDragging"
    :aria-label="label"
    :title="preview ? undefined : `${label} · ${dimensions.cols}×${dimensions.rows}`"
    @contextmenu="onContextMenu"
    @dragstart.prevent
  >
    <slot />
  </div>
</template>
