<script setup lang="ts">
import { computed, ref, watch } from 'vue';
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
    smooth?: boolean;
  }>(),
  { icon: 'music', size: 48, fit: 'cover', eager: false },
);
const failed = ref(false);
const shown = ref<string>();
const pending = ref<string>();
const layers = computed(() =>
  [shown.value, pending.value].filter((src): src is string => Boolean(src)),
);
watch(
  () => props.src,
  (src) => {
    failed.value = false;
    if (!props.smooth) return;
    if (!src) shown.value = undefined;
    pending.value = src === shown.value ? undefined : src;
  },
  { immediate: true },
);
function finish(src: string, ok: boolean) {
  if (pending.value !== src) return;
  shown.value = ok ? src : undefined;
  pending.value = undefined;
}
</script>

<template>
  <span
    class="media-artwork"
    :style="{
      '--artwork-size': typeof size === 'number' ? size + 'px' : size,
      '--artwork-fit': fit,
    }"
  >
    <template v-if="smooth">
      <UiIcon v-if="!shown" :name="icon" :size="'62%'" />
      <TransitionGroup name="media-artwork-image">
        <img
          v-for="layer in layers"
          :key="layer"
          :src="layer"
          :alt="layer === shown ? (alt ?? '') : ''"
          :aria-hidden="layer !== shown || undefined"
          :class="{ 'is-loading': layer !== shown }"
          decoding="async"
          @load="finish(layer, true)"
          @error="finish(layer, false)"
        />
      </TransitionGroup>
    </template>
    <img
      v-else-if="src && !failed"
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
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: var(--artwork-size);
  height: var(--artwork-size);
  min-height: 0;
  overflow: hidden;
  border-radius: calc(var(--artwork-size) * 0.22);
  background: var(--meowv-os-tile);
  color: var(--text-muted);
}

.media-artwork-image-leave-active,
.media-artwork img.is-loading {
  pointer-events: none;
}
.media-artwork-image-leave-active {
  z-index: 0;
}
.media-artwork img {
  width: 100%;
  height: 100%;
  object-fit: var(--artwork-fit);
}
.media-artwork img[aria-hidden],
.media-artwork-image-leave-active {
  position: absolute;
  inset: 0;
}
.media-artwork img {
  position: absolute;
  inset: 0;
  transition: opacity 230ms ease;
}
.media-artwork img.is-loading,
.media-artwork-image-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .media-artwork img {
    transition: none;
  }
}
</style>
