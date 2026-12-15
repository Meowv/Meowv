<script setup lang="ts">
import MediaArtwork from './MediaArtwork.vue';

defineProps<{ src?: string; active: boolean }>();
</script>

<template>
  <span class="media-vinyl" :class="{ 'is-active': active }" aria-hidden="true">
    <span class="media-vinyl-disc">
      <MediaArtwork :src="src" size="82%" eager smooth />
    </span>
    <span class="media-vinyl-sheen"></span>
  </span>
</template>

<style scoped>
.media-vinyl {
  position: relative;
  display: grid;
  width: var(--media-visual-side);
  aspect-ratio: 1;
}
.media-vinyl-disc {
  display: grid;
  place-items: center;
  border-radius: 50%;
  background:
    repeating-radial-gradient(
      circle closest-side,
      rgb(255 255 255 / 6%) 0 0.6px,
      transparent 1.1px 3px
    ),
    radial-gradient(circle, #18191d 66%, #282a31 76%, #101115 95%, #393b43 100%);
  box-shadow:
    0 3px 8px rgb(9 11 16 / 28%),
    0 0 0 1px rgb(255 255 255 / 15%);
  --artwork-radius: 50%;
  --artwork-background: #24262e;
  --artwork-color: #d5d9e1;
  animation: media-vinyl-spin 24s linear infinite paused;
}
.media-vinyl-sheen {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
  mask-image: radial-gradient(circle closest-side, transparent 82%, #000 83%);
  background: conic-gradient(
    from 20deg,
    transparent 10%,
    #fff3 24%,
    transparent 43% 59%,
    #fff2 71%,
    transparent 85%
  );
}
.is-active .media-vinyl-disc {
  animation-play-state: running;
}
:global([inert] .media-vinyl.is-active .media-vinyl-disc),
:global([data-dragging] .media-vinyl.is-active .media-vinyl-disc) {
  animation-play-state: paused;
}
@keyframes media-vinyl-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .media-vinyl-disc {
    animation: none;
  }
}
</style>
