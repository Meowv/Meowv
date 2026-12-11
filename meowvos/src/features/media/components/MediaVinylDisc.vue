<script setup lang="ts">
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import MediaArtwork from './MediaArtwork.vue';
import MediaTransport from './MediaTransport.vue';

defineProps<{
  src?: string;
  active: boolean;
  primaryDisabled?: boolean;
  phase: MediaPhase;
  t: Translate;
}>();
const emit = defineEmits<{ toggle: [] }>();
</script>

<template>
  <div
    class="media-vinyl"
    :class="{ 'is-active': active }"
    :data-vinyl-phase="phase === 'playing' ? 'playing' : 'paused'"
  >
    <div class="media-vinyl-disc" aria-hidden="true">
      <MediaArtwork :src="src" size="36%" eager smooth />
    </div>
    <span class="media-vinyl-sheen" aria-hidden="true"></span>
    <svg class="media-vinyl-arm" viewBox="0 0 52 106" aria-hidden="true">
      <path d="M39 14v47c0 15-5 23-18 33" fill="none" stroke="#373343" stroke-width="4" />
      <path d="M38 13v47c0 15-5 23-18 33" fill="none" stroke="#c6c1ce" stroke-width="2" />
      <path d="M37 17v43c0 12-5 23-17 31" fill="none" stroke="#fff3f7" stroke-width="0.8" />
      <circle cx="38" cy="13" r="7" fill="#61596a" />
      <circle cx="38" cy="12" r="5.5" fill="#ded8e5" />
      <circle cx="38" cy="12" r="2.5" fill="#b4acbe" />
      <path d="m23 89 4 5-12 9-4-5z" fill="#eee7f1" />
    </svg>
    <MediaTransport
      class="media-vinyl-control"
      :phase="phase"
      :primary-disabled="primaryDisabled"
      :t="t"
      :show-previous="false"
      :show-next="false"
      @toggle="emit('toggle')"
    />
  </div>
</template>

<style scoped>
.media-vinyl {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--media-visual-side);
  overflow: hidden;
  aspect-ratio: 1;
  flex: none;
}
.media-vinyl-disc {
  position: absolute;
  top: 50%;
  left: 0;
  width: 89%;
  aspect-ratio: 1;
  translate: 0 -50%;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background:
    repeating-radial-gradient(circle closest-side, #ffffff0e 0 0.7px, transparent 1.3px 3.1px),
    radial-gradient(
      circle,
      #292733 0 25%,
      #0a0910 26% 43%,
      #22212a 56%,
      #111017 80%,
      #08070c 97%,
      #433b49 98%
    );
  box-shadow:
    0 4px 14px #0e0a2780,
    inset 0 0 0 1px rgb(255 255 255 / 8%);
  animation: media-vinyl-spin 20s linear infinite paused;
}
.media-vinyl-sheen {
  position: absolute;
  top: 50%;
  left: 5.5%;
  width: 89%;
  aspect-ratio: 1;
  translate: 0 -50%;
  border-radius: 50%;
  pointer-events: none;
  background: conic-gradient(
    from 18deg,
    #ffffff05,
    #ffffff00 15%,
    #e6d4fe30 28%,
    #ffffff00 40%,
    #ffffff00 62%,
    #f8f1ff32 71%,
    #ffffff00 87%,
    #ffffff05
  );
  opacity: 0.58;
}
.media-vinyl[data-vinyl-phase='playing'] .media-vinyl-sheen {
  opacity: 1;
}
.media-vinyl-disc :deep(.media-artwork) {
  border-radius: 50%;
  background: #3f3653;
  color: #cabbdc;
}
.media-vinyl-arm {
  position: absolute;
  z-index: 1;
  top: -1%;
  right: -1%;
  width: 31%;
  height: 74%;
  overflow: visible;
  transform: rotate(-15deg) translateY(-3px);
  transform-origin: 73% 12%;
  opacity: 0.92;
  filter: drop-shadow(1px 2px 2px #07040d70);
  transition: transform 420ms cubic-bezier(0.2, 0.65, 0.25, 1);
  pointer-events: none;
}
.media-vinyl-control {
  position: relative;
  z-index: 2;
  margin-inline-end: 11%;
  --media-ink: #fff;
  --media-button: rgb(11 13 30 / 70%);
  --media-button-hover: rgb(11 13 30 / 86%);
  width: 100%;
  justify-content: center;
}
.media-vinyl-control :deep(button) {
  --transport-primary-size: clamp(16px, calc(var(--media-visual-side) * 0.38), 48px);
}
.is-active .media-vinyl-disc {
  animation-play-state: running;
}
.is-active .media-vinyl-arm {
  transform: rotate(14deg) translateY(0);
  opacity: 1;
}
:global([inert] .media-vinyl-disc),
:global([data-dragging] .media-vinyl-disc) {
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
  .media-vinyl-arm {
    transition: none;
  }
}
</style>
