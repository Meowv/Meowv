<script setup lang="ts" generic="T extends string | number | null">
import { overlaysLocked } from '@/shared/composables/useToast';
import { computed, ref, watch } from 'vue';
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

watch(
  overlaysLocked,
  (locked) => {
    if (locked) anchor.value = undefined;
  },
  { flush: 'sync' },
);
function open(event: Event): void {
  if (overlaysLocked.value) return;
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
    class="meowv-os-select settings-select meowv-os-control-glow"
    :aria-label="label + '：' + (entries.find((item) => item.checked)?.label ?? '')"
    aria-haspopup="menu"
    :aria-expanded="!!anchor"
    @click="open"
    @keydown.down.prevent="open"
    @keydown.esc="dismiss"
  >
    <span>{{ entries.find((item) => item.checked)?.label }}</span>
    <UiIcon name="chevron-right" :size="14" class="meowv-os-select-arrow settings-select-arrow" />
  </button>
  <Teleport to="body">
    <ContextMenu
      v-if="anchor"
      class="meowv-os-select-menu settings-select-menu"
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
.meowv-os-select {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 56%;
  min-height: var(--control-size-compact);
  padding: 3px 8px;
  border-radius: var(--radius-control-compact);
  background: var(--meowv-os-selected);
  color: var(--text);
}
.meowv-os-select:hover {
  background: var(--meowv-os-hover);
}
.meowv-os-select:is(:focus-visible, [aria-expanded='true']) {
  background: var(--meowv-os-focus);
}
.meowv-os-select > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meowv-os-select-arrow {
  flex: none;
  transform: rotate(90deg);
  color: var(--meowv-os-accent);
}
@media (pointer: coarse) {
  .meowv-os-select {
    min-height: var(--control-size-touch);
  }
}
</style>
<style>
.meowv-os-select-menu.context-menu-glass {
  z-index: var(--system-layer-select);
  animation: meowv-os-select-in var(--duration-normal) var(--ease-out);
}
@keyframes meowv-os-select-in {
  from {
    opacity: 0;
    translate: 0 -3px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
.meowv-os-select-menu [role='menuitemradio'] > span:first-child {
  display: none;
}
</style>
