<script setup lang="ts">
import { computed } from 'vue';
import { MediaArtwork, MediaArtworkBackground, MediaWave } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { RadioStation } from '../services/directory';
import { stationSubtitle } from '../format';
const props = defineProps<{
  station: RadioStation | null;
  phase: MediaPhase;
  playing: boolean;
  canPrevious: boolean;
  canNext: boolean;
  direction: number;
  language: string;
  t: Translate;
}>();
const emit = defineEmits<{ play: []; previous: []; next: [] }>();
const busy = computed(() => ['resolving', 'buffering', 'retrying'].includes(props.phase));
let pointer: { x: number; y: number; id: number } | null = null;
function start(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('button'))
    return;
  pointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
  (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
}
function end(event: PointerEvent) {
  const start = pointer;
  pointer = null;
  if (!start || start.id !== event.pointerId) return;
  const x = event.clientX - start.x,
    y = event.clientY - start.y;
  if (Math.abs(x) < 50 || Math.abs(x) < Math.abs(y) * 1.5) return;
  if (x < 0 && props.canNext) emit('next');
  else if (x > 0 && props.canPrevious) emit('previous');
}
</script>
<template>
  <div
    class="radio-card media-themed"
    @pointerdown="start"
    @pointerup="end"
    @pointercancel="pointer = null"
  >
    <MediaArtworkBackground :src="station?.iconUrl" live />
    <Transition :name="direction > 0 ? 'card-next' : 'card-prev'" mode="out-in">
      <div :key="station?.uuid" class="radio-card-content">
        <MediaArtwork
          :src="station?.iconUrl"
          icon="radio"
          fit="contain"
          size="clamp(56px, 32cqh, 160px)"
          eager
        />
        <h2 :title="station?.name">{{ station?.name ?? t('radio.choose') }}</h2>
        <p>{{ station ? stationSubtitle(station, language) : t('radio.pickHint') }}</p>
      </div>
    </Transition>
    <MediaWave class="radio-card-wave" :active="playing" />
    <div class="radio-card-actions">
      <button
        type="button"
        class="radio-card-step"
        :disabled="!canPrevious"
        :aria-label="t('radio.cardPrevious')"
        @click="emit('previous')"
      >
        <UiIcon name="chevron-left" :size="18" />
      </button>
      <button
        type="button"
        class="radio-card-play"
        :disabled="!station"
        :aria-label="
          t(
            busy
              ? 'media.cancel'
              : playing
                ? 'media.pause'
                : phase === 'error'
                  ? 'media.retry'
                  : 'media.play',
          )
        "
        :aria-busy="busy || undefined"
        @click="emit('play')"
      >
        <UiIcon
          :name="busy ? 'loader' : playing ? 'player-pause' : 'player-play'"
          :size="24"
          :class="{ 'radio-card-spin': busy }"
        />
      </button>
      <button
        type="button"
        class="radio-card-step"
        :disabled="!canNext"
        :aria-label="t('radio.cardNext')"
        @click="emit('next')"
      >
        <UiIcon name="chevron-right" :size="18" />
      </button>
    </div>
  </div>
</template>
<style scoped>
.radio-card {
  display: grid;
  justify-items: center;
  gap: 14px;
  padding: 16px 20px 20px;
  width: min(88%, 440px);
  border-radius: var(--radius-widget);
  text-align: center;
  touch-action: pan-y;
  min-width: 0;
}
.radio-card-content {
  display: grid;
  justify-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
}
.radio-card h2 {
  max-width: 100%;
  margin: 4px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 18px;
  font-weight: 650;
}
.radio-card p {
  margin: 0;
  color: var(--media-secondary);
  font-size: 12px;
}
.radio-card-wave {
  height: 23px;
}
.radio-card-actions {
  display: flex;
  align-items: center;
  gap: 18px;
}
.radio-card button {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--media-secondary);
  cursor: pointer;
}
.radio-card button:disabled {
  opacity: 0.4;
  cursor: default;
}
.radio-card button:hover:not(:disabled) {
  background: var(--meowv-os-hover);
}
.radio-card .radio-card-play {
  width: 48px;
  height: 48px;
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
.radio-card .radio-card-play:hover {
  background: var(--meowv-os-accent);
}
.radio-card button:focus-visible {
  background: var(--meowv-os-hover);
}
.card-next-enter-active,
.card-next-leave-active,
.card-prev-enter-active,
.card-prev-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}
.card-next-enter-from,
.card-prev-leave-to {
  opacity: 0;
  transform: translateX(16px);
}
.card-prev-enter-from,
.card-next-leave-to {
  opacity: 0;
  transform: translateX(-16px);
}
.radio-card-spin {
  animation: radio-spin 900ms linear infinite;
}
@keyframes radio-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .radio-card-spin {
    animation: none;
  }
  .card-next-enter-active,
  .card-next-leave-active,
  .card-prev-enter-active,
  .card-prev-leave-active {
    transition: none;
    transform: none;
  }
}
</style>
