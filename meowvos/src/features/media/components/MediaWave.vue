<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { useMediaVisualActivity } from '../visualActivity';

defineProps<{ active: boolean }>();
const wave = useTemplateRef<HTMLElement>('wave');
const { onScreen, documentVisible } = useMediaVisualActivity(wave);
const heights = [
  15, 23, 38, 55, 27, 70, 87, 48, 82, 100, 62, 41, 72, 57, 33, 55, 68, 50, 31, 43, 28, 16,
];
</script>

<template>
  <div
    ref="wave"
    class="media-wave"
    :class="{ 'is-active': active && onScreen && documentVisible }"
    aria-hidden="true"
  >
    <i
      v-for="(height, index) in heights"
      :key="index"
      :style="{
        '--height': height + '%',
        '--delay': -index * 95 + 'ms',
        '--speed': 620 + ((index * 137) % 740) + 'ms',
      }"
    />
  </div>
</template>

<style scoped>
.media-wave {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(1px, 0.9cqw, 5px);
  height: 100%;
  min-height: 12px;
  color: var(--media-progress-fill, var(--meowv-os-accent));
}
.media-wave i {
  flex: 1;
  min-width: 0;
  height: var(--height);
  border-radius: 9px;
  background: currentColor;
  opacity: 0.64;
  transform: scaleY(0.3);
  transition: transform 220ms ease;
}
.media-wave.is-active i {
  animation: media-wave-breathe var(--speed) ease-in-out var(--delay) infinite alternate;
}
:global([inert] .media-wave.is-active i),
:global([data-dragging] .media-wave.is-active i) {
  animation: none;
}
@keyframes media-wave-breathe {
  from {
    transform: scaleY(0.35);
  }
  to {
    transform: scaleY(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .media-wave i,
  .media-wave.is-active i {
    animation: none;
    transition: none;
  }
}
</style>
