<script setup lang="ts">
import { MediaArtwork, MediaArtworkBackground, MediaTransport, MediaWave } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { RadioStation } from '../services/directory';
import { stationSubtitle } from '../format';
const props = defineProps<{
  station: RadioStation | null;
  phase: MediaPhase;

  canPrevious: boolean;
  canNext: boolean;
  direction: number;
  language: string;
  t: Translate;
}>();
const emit = defineEmits<{ play: []; previous: []; next: [] }>();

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
    <MediaArtworkBackground :src="station?.iconUrl" live widget />
    <Transition :name="direction > 0 ? 'card-next' : 'card-prev'">
      <div :key="station?.uuid" class="radio-card-content">
        <MediaArtwork
          :src="station?.iconUrl"
          icon="radio"
          fit="contain"
          size="min(40cqw, 43cqh, 240px)"
          eager
        />
        <h2 :title="station?.name">{{ station?.name ?? t('radio.choose') }}</h2>
        <p>{{ station ? stationSubtitle(station, language) : t('radio.pickHint') }}</p>
      </div>
    </Transition>
    <MediaWave class="radio-card-wave" :active="phase === 'playing'" />

    <button
      type="button"
      class="radio-card-step"
      :disabled="!canPrevious"
      :aria-label="t('radio.cardPrevious')"
      @click="emit('previous')"
    >
      <UiIcon name="chevron-left" :size="18" />
    </button>
    <MediaTransport
      :phase="phase"
      source="radio"
      :show-previous="false"
      :show-next="false"
      :primary-disabled="!station"
      :t="t"
      @toggle="emit('play')"
    />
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
</template>
<style scoped>
.radio-card {
  position: relative;
  container: station / size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto auto;
  justify-items: center;
  align-items: center;
  border-radius: var(--radius-widget);
  touch-action: pan-y;
  min-width: 0;
  overflow: hidden;
  padding: 12px 0 18px;
  gap: 8px;
}
.radio-card-content {
  grid-area: 1 / 1;
  grid-template-columns: minmax(0, 1fr);
  display: grid;
  justify-items: center;
  gap: clamp(3px, 2cqh, 12px);
  min-width: 0;
  max-width: calc(100% - 112px);
  text-align: center;
}
.radio-card-content :deep(.media-artwork) {
  --artwork-radius: 14%;
  box-shadow: 0 10px 24px #10132020;
}
.radio-card h2,
.radio-card p {
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  margin: 0;
}
.radio-card h2 {
  font-size: clamp(18px, 4cqw, 30px);
  font-weight: 650;
  margin-top: 2cqh;
}
.radio-card p {
  font-size: 13px;
  color: var(--media-secondary);
}
.radio-card-wave {
  height: 18px;
}
.radio-card-step {
  position: absolute;
  top: calc(50% - 20px);
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: var(--media-button);
  color: inherit;
  cursor: pointer;
}
.radio-card-step:first-of-type {
  left: 5%;
}
.radio-card-step:last-of-type {
  right: 5%;
}
.radio-card-step:disabled {
  opacity: 0.36;
  cursor: default;
}
.radio-card-step:hover:not(:disabled) {
  background: var(--media-button-hover);
}
.radio-card :deep(.media-transport) {
  --transport-primary-size: 48px;
  --transport-primary-background: var(--media-ink);
  --transport-primary-color: light-dark(white, #15191f);
  --transport-primary-hover: color-mix(in srgb, var(--media-ink) 86%, transparent);
}
@container station (max-height:300px) {
  .radio-card-wave {
    display: none;
  }
  .radio-card :deep(.media-transport) {
    --transport-primary-size: 36px;
    --transport-play-icon: 22px;
  }
  .radio-card-content :deep(.media-artwork) {
    width: 32cqh;
    height: 32cqh;
  }
  .radio-card h2 {
    margin-top: 0;
    font-size: 16px;
  }
}
@container station (max-height:180px) {
  .radio-card-content {
    grid-template-columns: auto minmax(0, 1fr);
    text-align: start;
    justify-items: start;
    gap: 0 10px;
  }
  .radio-card-content :deep(.media-artwork) {
    grid-row: 1/3;
    width: min(46cqh, 64px);
    height: min(46cqh, 64px);
  }
  .radio-card-content h2 {
    align-self: end;
  }
  .radio-card-content p {
    align-self: start;
  }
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
@media (prefers-reduced-motion: reduce) {
  .card-next-enter-active,
  .card-next-leave-active,
  .card-prev-enter-active,
  .card-prev-leave-active {
    transition: none;
    transform: none;
  }
}
</style>
