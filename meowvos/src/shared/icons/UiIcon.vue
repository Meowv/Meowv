<script setup lang="ts">
import { UI_ICONS, type UiIconName } from './registry/ui';

withDefaults(
  defineProps<{
    name: UiIconName;
    size?: number | string;
    stroke?: number;
    title?: string;
  }>(),
  { size: 18, stroke: 1.75 },
);
</script>

<template>
  <component
    :is="UI_ICONS[name]"
    :width="size"
    :height="size"
    :stroke="String(stroke)"
    color="currentColor"
    :role="title ? 'img' : undefined"
    :aria-label="title"
    :aria-hidden="title ? undefined : 'true'"
    focusable="false"
    class="meowv-os-ui-icon"
  />
</template>

<style scoped>
.meowv-os-ui-icon {
  display: block;
  flex-shrink: 0;
}
</style>
