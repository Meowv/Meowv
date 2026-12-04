<script setup lang="ts">
import { computed } from 'vue';
import { resolveAppIcon } from './aliases';
import AppIcon from './AppIcon.vue';
import UiIcon from './UiIcon.vue';
import { isUiIconName } from './registry/ui';

const props = withDefaults(
  defineProps<{
    name: string;
    size?: number | string;
    variant?: 'tile' | 'line';
    strokeWidth?: number;
    title?: string;
  }>(),
  { size: 20, variant: 'line', strokeWidth: 1.75 },
);

const lineName = computed(() => {
  const aliases = {
    gear: 'settings',
    check: 'confirm',
    plus: 'add',
    'app-default': 'apps',
  } as const;
  const name = aliases[props.name as keyof typeof aliases] ?? props.name;
  return isUiIconName(name) ? name : 'apps';
});
</script>

<template>
  <AppIcon v-if="variant === 'tile'" :name="resolveAppIcon(name)" :size="size" :title="title" />
  <UiIcon v-else :name="lineName" :size="size" :stroke="strokeWidth" :title="title" />
</template>
