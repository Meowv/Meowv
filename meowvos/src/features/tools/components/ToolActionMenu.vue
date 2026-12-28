<script setup lang="ts">
import { ref } from 'vue';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { UiIcon } from '@/shared/icons';
import type { Action } from '../session/commands';
const props = defineProps<{ label: string; items: Action[]; compact?: boolean }>();
const anchor = ref<HTMLButtonElement>(),
  open = ref(false);
function select(id: string) {
  open.value = false;
  const item = props.items.find((item) => item[0] === id);
  if (item && item[3] !== false) void item[2]();
}
</script>
<template>
  <button
    ref="anchor"
    type="button"
    :title="label"
    :aria-label="label"
    aria-haspopup="menu"
    :aria-expanded="open"
    @click="open = !open"
  >
    <UiIcon v-if="compact" name="more" :size="18" /><template v-else
      >{{ label }} <UiIcon name="chevron-down" :size="14"
    /></template>
  </button>
  <ContextMenu
    v-if="open"
    :anchor="anchor"
    :return-target="anchor"
    placement="left-start"
    :entries="items.map(([id, label, , enabled]) => ({ id, label, disabled: enabled === false }))"
    @select="select"
    @close="open = false"
  />
</template>
