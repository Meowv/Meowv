<script setup lang="ts" generic="T extends string | number">
import { computed, ref } from 'vue';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { UiIcon } from '@/shared/icons';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  values: readonly T[];
  options: readonly { value: T; label: string }[];
  label: string;
  allLabel?: string;
  summary?: string;
}>();
const emit = defineEmits<{ change: [value: T[]] }>();
const anchor = ref<{ x: number; y: number; width: number; trigger: HTMLButtonElement }>();
const ALL = '__all__';
const selected = computed(() => new Set(props.values));
const entries = computed(() => [
  {
    id: ALL,
    label: props.allLabel ?? '全部',
    checked: selected.value.size === 0,
    checkbox: true,
  },
  ...props.options.map((option) => ({
    id: String(option.value),
    label: option.label,
    checked: selected.value.has(option.value),
    checkbox: true,
  })),
]);
const summary = computed(() =>
  props.summary ??
  (selected.value.size === 0 || selected.value.size === props.options.length
    ? props.allLabel ?? '全部'
    : props.options.find((option) => selected.value.has(option.value))?.label ?? ''),
);

function open(event: Event): void {
  if (anchor.value) return;
  const trigger = event.currentTarget as HTMLButtonElement;
  const rect = trigger.getBoundingClientRect();
  anchor.value = { x: rect.left, y: rect.bottom + 4, width: rect.width, trigger };
}

function dismiss(event: KeyboardEvent): void {
  if (!anchor.value) return;
  event.preventDefault();
  anchor.value = undefined;
}

function choose(id: string): void {
  if (id === ALL) {
    emit('change', []);
    return;
  }
  const option = props.options.find((option) => String(option.value) === id);
  if (!option) return;
  emit(
    'change',
    selected.value.has(option.value)
      ? props.values.filter((value) => value !== option.value)
      : [...props.values, option.value],
  );
}
</script>

<template>
  <button
    type="button"
    v-bind="$attrs"
    class="studio-multi-select studio-control-glow"
    :aria-label="label + '：' + summary"
    aria-haspopup="menu"
    :aria-expanded="!!anchor"
    @click="open"
    @keydown.down.prevent="open"
    @keydown.esc="dismiss"
  >
    <span>{{ summary }}</span>
    <UiIcon name="chevron-right" :size="14" class="studio-multi-select-arrow" />
  </button>
  <Teleport to="body">
    <ContextMenu
      v-if="anchor"
      class="studio-multi-select-menu"
      :entries="entries"
      :x="anchor.x"
      :y="anchor.y"
      :return-target="anchor.trigger"
      :min-width="Math.max(anchor.width, 180)"
      @select="choose"
      @close="anchor = undefined"
    />
  </Teleport>
</template>

<style scoped>
.studio-multi-select {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 30px;
  padding: 3px 8px;
  border-radius: 8px;
  background: var(--studio-selected);
  color: var(--text);
}
.studio-multi-select:is(:hover, [aria-expanded='true']) {
  background: var(--studio-hover);
}
.studio-multi-select > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.studio-multi-select-arrow {
  flex: none;
  transform: rotate(90deg);
  color: var(--studio-accent);
}
</style>
<style>
.studio-multi-select-menu.context-menu-glass {
  z-index: 1000;
}
</style>
