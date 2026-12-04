<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { isAppIconName } from './aliases';
import { appIconSources, type AppIconName } from './registry/apps';
import type { UiIconName } from './registry/ui';
import UiIcon from './UiIcon.vue';

const props = withDefaults(
  defineProps<{
    name: AppIconName | UiIconName;
    size?: number | string;
    title?: string;
  }>(),
  { size: 48 },
);

const sizeCss = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size));
const sources = computed(() =>
  isAppIconName(props.name) ? appIconSources(props.name) : undefined,
);
const legacyName = computed(() => (isAppIconName(props.name) ? undefined : props.name));
const useFallback = ref(false);
watch(
  () => props.name,
  () => {
    useFallback.value = false;
  },
);
</script>

<template>
  <img
    v-if="sources"
    :key="name"
    :style="{ width: sizeCss, height: sizeCss }"
    :src="useFallback ? sources.fallback : (sources.local ?? sources.fallback)"
    :srcset="useFallback ? undefined : sources.srcset"
    :alt="title ?? ''"
    class="studio-app-art"
    draggable="false"
    @error="useFallback = true"
  />
  <UiIcon v-else-if="legacyName" :name="legacyName" :size="size" :title="title" />
</template>

<style scoped>
.studio-app-art {
  display: block;
  flex: none;
  object-fit: contain;
  user-select: none;
}
</style>
