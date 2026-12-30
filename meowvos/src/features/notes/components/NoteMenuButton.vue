<script setup lang="ts">
import { ref } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { UiIconName } from '@/shared/icons/types';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';

defineProps<{ label: string; entries: readonly MenuEntry[]; icon?: UiIconName }>();
const emit = defineEmits<{ select: [id: string] }>();
const anchor = ref<HTMLButtonElement>();
const position = ref<{ x: number; y: number }>();
const host = ref<HTMLElement>();
function toggle() {
  host.value = anchor.value?.closest<HTMLElement>('[data-window-host]') ?? document.body;
  const rect = anchor.value?.getBoundingClientRect();
  position.value = position.value || !rect ? undefined : { x: rect.left, y: rect.bottom + 3 };
}
function select(id: string) {
  position.value = undefined;
  emit('select', id);
}
</script>

<template>
  <button
    ref="anchor"
    type="button"
    class="note-icon-button meowv-os-control-glow"
    :aria-label="label"
    :title="label"
    aria-haspopup="menu"
    :aria-expanded="!!position"
    data-no-drag
    @pointerdown.stop
    @click.stop="toggle"
  >
    <UiIcon :name="icon ?? 'more'" :size="17" />
  </button>
  <Teleport v-if="host && position" :to="host">
    <ContextMenu
      v-bind="position"
      :entries="entries"
      :return-target="anchor"
      :anchor="anchor"
      @select="select"
      @close="position = undefined"
    />
  </Teleport>
</template>
