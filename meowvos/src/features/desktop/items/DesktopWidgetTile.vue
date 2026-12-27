<script setup lang="ts">
import { computed } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
import { WIDGET_SPAN_CLASS } from '@/domain/desktop';
import { desktopItemTitle } from './itemTitle';
import { getWidgetDefinition, widgetSizeLabel } from '@/features/widgets';
import { usePreferencesStore } from '@/features/preferences';

/**
 * 组件外框。
 *
 * 负责网格占位、玻璃外壳与放置提示；内容由调用方插槽提供，
 * 因此本组件无需知道承载的是 15 个组件中的哪一个。
 * 数值取自 `DesktopWidget.tsx:106-121` / `tokens.md` §4：
 * `rounded-[20px] border border-transparent shadow-[0_4px_24px_rgba(0,0,0,0.3)] bg-black/30
 * backdrop-blur-2xl isolate`。
 */

const props = withDefaults(
  defineProps<{
    item: DesktopItem;
    preview?: boolean;
    isDragging?: boolean;
    isDropTarget?: boolean;
  }>(),
  { isDragging: false, isDropTarget: false },
);

const emit = defineEmits<{
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void;
}>();

/**
 * 跨列/跨行类名必须是字面量：Tailwind 扫描器看不到模板拼出的类名，
 * 计算得到的 `col-span-${n}` 会静默失去对应 CSS。
 */
const settings = usePreferencesStore();
const label = computed(() => desktopItemTitle(props.item, settings.t));
const definition = computed(() => getWidgetDefinition(props.item.widgetType));
const size = computed(() => props.item.widgetSize ?? 'medium');
const span = computed(() => WIDGET_SPAN_CLASS[size.value] ?? WIDGET_SPAN_CLASS.medium);
const material = computed(() =>
  definition.value?.layout.unframedSizes?.includes(size.value)
    ? 'icon'
    : (definition.value?.layout.material ?? 'neutral'),
);

/** 透明度只作用于玻璃背景，低值时文字仍然清晰。 */
const backgroundAlpha = computed(() => {
  const opacity = props.item.widgetOpacity;
  if (typeof opacity !== 'number' || Number.isNaN(opacity)) return 1;
  const clamped = Math.min(100, Math.max(0, opacity));
  return clamped / 100;
});

function onContextMenu(event: MouseEvent): void {
  event.preventDefault();
  event.stopPropagation();
  emit('context', { item: props.item, x: event.clientX, y: event.clientY });
}
</script>

<template>
  <div
    class="desktop-widget-material meowv-os-widget-glass relative isolate cursor-default overflow-hidden rounded-[var(--radius-widget)] transition-[transform,scale,box-shadow,opacity] duration-200 ease-out will-change-transform"
    :class="[
      preview ? '' : span,
      isDropTarget ? 'brightness-110' : '',
      isDragging
        ? 'opacity-30'
        : isDropTarget || preview || definition?.interaction?.interactive
          ? ''
          : 'hover:scale-[1.02] active:scale-[0.985]',
    ]"
    :style="{ '--widget-fill-opacity': backgroundAlpha }"
    :data-widget-material="material"
    :data-item-id="preview ? undefined : item.id"
    :data-widget="preview ? undefined : item.widgetType"
    :data-dragging="isDragging ? 'true' : undefined"
    :aria-grabbed="isDragging"
    :role="preview ? undefined : 'group'"
    :aria-label="label"
    :title="preview ? undefined : `${label} · ${widgetSizeLabel(size)}`"
    @contextmenu="onContextMenu"
    @dragstart.prevent
  >
    <slot />
  </div>
</template>
