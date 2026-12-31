<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { windowContextMenuPosition, type WindowContextMenuPosition } from '@/shared/ui/contextMenu';
import { UiIcon, type UiIconName } from '@/shared/icons';
import type { Action } from '../session/commands';
const props = defineProps<{
  label: string;
  ariaLabel?: string;
  items: Action[];
  compact?: boolean;
  icon?: UiIconName;
  pressed?: boolean;
  title?: string;
  icons?: Record<string, UiIconName>;
  activeId?: string;
}>();
const anchor = ref<HTMLButtonElement>(),
  position = shallowRef<WindowContextMenuPosition>();
function toggle() {
  position.value = position.value
    ? undefined
    : anchor.value &&
      windowContextMenuPosition({ currentTarget: anchor.value, clientX: 0, clientY: 0 });
}
function select(id: string) {
  position.value = undefined;
  const item = props.items.find((item) => item[0] === id);
  if (item && item[3] !== false) void item[2]();
}
</script>
<template>
  <button
    ref="anchor"
    type="button"
    :title="title ?? label"
    :aria-label="ariaLabel ?? label"
    aria-haspopup="menu"
    :aria-expanded="!!position"
    :aria-pressed="pressed"
    @click="toggle"
  >
    <UiIcon v-if="compact" name="more" :size="18" /><template v-else
      ><UiIcon v-if="icon" :name="icon" :size="18" />{{ label
      }}<UiIcon name="chevron-down" :size="14"
    /></template>
  </button>
  <Teleport v-if="position" :to="position.portal">
    <ContextMenu
      :anchor="anchor"
      :return-target="anchor"
      placement="left-start"
      :layer="position.layer"
      :entries="
        items.map(([id, label, , enabled]) => ({
          id,
          label,
          disabled: enabled === false,
          icon: icons?.[id],
          ...(activeId !== undefined ? { checked: id === activeId } : {}),
        }))
      "
      @select="select"
      @close="position = undefined"
    />
  </Teleport>
</template>
