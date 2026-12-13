<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { useMediaVisualActivity } from '../visualActivity';
defineProps<{ active: boolean }>();
const { onScreen, documentVisible } = useMediaVisualActivity(useTemplateRef<HTMLElement>('wave'));
const heights = [18, 26, 38, 54, 68, 84, 100, 84, 68, 54, 38, 26, 18];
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
      :style="{ '--height': height + '%', '--delay': -index * 90 + 'ms' }"
    />
  </div>
</template>
<style scoped>
.media-wave {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(2px, 1.45cqw, 5px);
  height: 100%;
  min-height: 12px;
  color: var(--media-progress-fill);
  opacity: 0.64;
}
.media-wave i {
  width: clamp(2px, 1cqw, 3px);
  height: 2px;
  border-radius: 4px;
  background: currentColor;
}
.media-wave.is-active i {
  height: max(5px, var(--height));
  animation: broadcast 1350ms ease-in-out var(--delay) infinite alternate;
}
@keyframes broadcast {
  from {
    transform: scaleY(0.35);
  }
  to {
    transform: scaleY(0.95);
  }
}
:global([inert] .media-wave.is-active i),
:global([data-dragging] .media-wave.is-active i) {
  animation-play-state: paused;
}
@media (prefers-reduced-motion: reduce) {
  .media-wave.is-active i {
    animation: none;
  }
}
</style>
