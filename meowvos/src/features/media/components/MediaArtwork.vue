<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { AppIcon, UiIcon } from '@/shared/icons';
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
interface ImageLayer {
  id: number;
  src: string;
}

const failed = ref(false);
const shown = ref<ImageLayer>();
const pending = ref<ImageLayer>();
let sequence = 0;
const layers = computed(() =>
  [shown.value, pending.value].filter((layer): layer is ImageLayer => Boolean(layer)),
);
watch(
  () => [props.src, props.smooth] as const,
  ([src, smooth]) => {
    failed.value = false;
    if (!src || !smooth) shown.value = undefined;
    pending.value = smooth && src && src !== shown.value?.src ? { id: ++sequence, src } : undefined;
  },
  { immediate: true },
);
function finish(id: number, ok: boolean) {
  if (pending.value?.id !== id) return;
  shown.value = ok ? pending.value : undefined;
  pending.value = undefined;
}
</script>

<template>
  <span
    class="media-artwork"
    :class="{ 'is-logo': fit === 'contain' }"
    :style="{
      '--artwork-size': typeof size === 'number' ? size + 'px' : size,
      '--artwork-fit': fit,
    }"
  >
    <template v-if="smooth">
      <AppIcon v-if="!shown && (icon === 'music' || icon === 'radio')" :name="icon" size="100%" />
      <UiIcon v-else-if="!shown" :name="icon" :size="'62%'" />
      <TransitionGroup name="media-artwork-image">
        <img
          v-for="layer in layers"
          :key="layer.id"
          :src="layer.src"
          :alt="layer.id === shown?.id ? (alt ?? '') : ''"
          :aria-hidden="layer.id !== shown?.id || undefined"
          :class="{ 'is-loading': layer.id !== shown?.id }"
          decoding="async"
          @load="finish(layer.id, true)"
          @error="finish(layer.id, false)"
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
    <AppIcon v-else-if="icon === 'music' || icon === 'radio'" :name="icon" size="100%" />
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
  border-radius: var(--artwork-radius, calc(var(--artwork-size) * 0.22));
  background: var(--artwork-background, var(--meowv-os-tile));
  color: var(--artwork-color, var(--text-muted));
}

.media-artwork.is-logo:has(img:not(.meowv-os-app-art)) {
  background: #fafafa;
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
