<script setup lang="ts">
import { ref, watch } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { UiIconName } from '@/shared/icons/types';

const props = withDefaults(
  defineProps<{
    src?: string;
    alt?: string;
    icon?: UiIconName;
    size?: number | string;
    fit?: 'cover' | 'contain';
    eager?: boolean;
  }>(),
  { icon: 'music', size: 48, fit: 'cover', eager: false },
);
const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);
</script>

<template>
  <span
    class="media-artwork"
    :style="{
      '--artwork-size': typeof size === 'number' ? size + 'px' : size,
      '--artwork-fit': fit,
    }"
  >
    <img
      v-if="src && !failed"
      :src="src"
      :alt="alt ?? ''"
      :loading="eager ? 'eager' : 'lazy'"
      decoding="async"
      @error="failed = true"
    />
    <UiIcon v-else :name="icon" :size="'62%'" />
  </span>
</template>

<style scoped>
.media-artwork {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--artwork-size);
  height: var(--artwork-size);
  overflow: hidden;
  border-radius: calc(var(--artwork-size) * 0.22);
  background: var(--meowv-os-tile);
  color: var(--text-muted);
}

.media-artwork img {
  width: 100%;
  height: 100%;
  object-fit: var(--artwork-fit);
}
</style>
