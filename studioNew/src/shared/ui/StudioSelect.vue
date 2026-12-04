<script setup lang="ts" generic="T extends string | number | null">
import { computed, ref } from 'vue';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { UiIcon } from '@/shared/icons';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  value: T;
  options: readonly { value: T; label: string }[];
  label: string;
}>();
const emit = defineEmits<{ change: [value: T] }>();
const anchor = ref<{ x: number; y: number; width: number; trigger: HTMLButtonElement }>();
const entries = computed(() =>
  props.options.map((option) => ({
    id: String(option.value),
    label: option.label,
    checked: option.value === props.value,
  })),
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
  anchor.value = undefined;
  const option = props.options.find((option) => String(option.value) === id);
  if (option && option.value !== props.value) emit('change', option.value);
}
</script>

<template>
  <button
    type="button"
    v-bind="$attrs"
    class="studio-select settings-select studio-control-glow"
    :aria-label="label + '：' + (entries.find((item) => item.checked)?.label ?? '')"
    aria-haspopup="menu"
    :aria-expanded="!!anchor"
    @click="open"
    @keydown.down.prevent="open"
    @keydown.esc="dismiss"
  >
    <span>{{ entries.find((item) => item.checked)?.label }}</span>
    <UiIcon name="chevron-right" :size="14" class="studio-select-arrow settings-select-arrow" />
  </button>
  <Teleport to="body">
    <ContextMenu
      v-if="anchor"
      class="studio-select-menu settings-select-menu"
      :entries="entries"
      :x="anchor.x"
      :y="anchor.y"
      :return-target="anchor.trigger"
      :min-width="anchor.width"
      @select="choose"
      @close="anchor = undefined"
    />
  </Teleport>
</template>

<style scoped>
.studio-select {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 56%;
  min-height: 30px;
  padding: 3px 8px;
  border-radius: 8px;
  background: var(--studio-selected);
  color: var(--text);
}
.studio-select:is(:hover, [aria-expanded='true']) {
  background: var(--studio-focus);
}
.studio-select:focus-visible {
  background: var(--studio-focus);
}
.studio-select > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.studio-select-arrow {
  flex: none;
  transform: rotate(90deg);
  color: var(--studio-accent);
}
</style>
<style>
.studio-select-menu.context-menu-glass {
  z-index: 1000;
  animation: studio-select-in 160ms var(--ease-out);
}
@keyframes studio-select-in {
  from {
    opacity: 0;
    translate: 0 -3px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
.studio-select-menu [role='menuitemradio'] > span:first-child {
  display: none;
}
</style>
