<script setup lang="ts">
import { ref, watch } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { UiIconName } from '@/shared/icons/types';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import {
  windowContextMenuPosition,
  type MenuEntry,
  type WindowContextMenuPosition,
} from '@/shared/ui/contextMenu';

const props = defineProps<{
  label: string;
  icon?: UiIconName;
  entries: readonly MenuEntry[];
  visible?: boolean;
  isForeground?: () => boolean;
  iconOnly?: boolean;
}>();
const emit = defineEmits<{ select: [id: string, trigger: HTMLElement] }>();
const position = ref<WindowContextMenuPosition>();
const button = ref<HTMLButtonElement>();
function ownerActive() {
  const trigger = position.value?.trigger;
  return (props.isForeground?.() ?? true) && !trigger?.closest('[inert], [data-window-minimized]');
}
function openAnchored(): boolean {
  if (position.value || !button.value || button.value.disabled || !ownerActive()) return false;
  const anchor = windowContextMenuPosition({ currentTarget: button.value, clientX: 0, clientY: 0 });
  if (!anchor) return false;
  position.value = anchor;
  return true;
}
defineExpose({ openAnchored });
function toggle() {
  if (position.value) position.value = undefined;
  else openAnchored();
}
function choose(id: string) {
  const trigger = position.value?.trigger;
  if (!trigger || !ownerActive()) return;
  position.value = undefined;
  emit('select', id, trigger);
}
watch(
  () => [props.visible === false, props.isForeground && !props.isForeground()],
  ([hidden, background]) => {
    if (hidden || background) position.value = undefined;
  },
);
</script>

<template>
  <button
    ref="button"
    type="button"
    class="editor-menu-trigger"
    :aria-label="label"
    :title="label"
    aria-haspopup="menu"
    :aria-expanded="!!position"
    :disabled="!entries.some(({ disabled }) => !disabled)"
    data-no-drag
    @click="toggle"
    @keydown.down.prevent="openAnchored"
  >
    <UiIcon v-if="icon" :name="icon" :size="18" />
    <span v-if="!iconOnly">{{ label }}</span>
    <UiIcon v-if="!iconOnly" name="chevron-down" :size="12" />
  </button>
  <Teleport v-if="position" :to="position.portal">
    <ContextMenu
      class="editor-context-menu"
      :aria-label="label"
      :entries="entries"
      :anchor="position.trigger"
      :return-target="position.trigger"
      :layer="position.layer"
      :owner-active="ownerActive"
      placement="left-start"
      :offset="4"
      :draggable="false"
      @select="choose"
      @close="position = undefined"
    />
  </Teleport>
</template>

<style scoped>
.editor-menu-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex: none;
  white-space: nowrap;
}
@media (pointer: coarse) {
  :global(.editor-context-menu [role^='menuitem']) {
    min-block-size: var(--control-size-touch);
  }
}
</style>
