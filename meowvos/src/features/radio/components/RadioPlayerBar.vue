<script setup lang="ts">
import { computed } from 'vue';
import { MediaArtwork, MediaTransport, MediaVolume } from '@/features/media';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { RadioStation } from '../services/directory';

const props = defineProps<{
  station: RadioStation | null;
  phase: MediaPhase;
  navigationPending?: 'previous' | 'next' | null;
  canPrevious: boolean;
  canNext: boolean;
  volume: number;
  muted: boolean;
  t: Translate;
}>();
const emit = defineEmits<{
  toggle: [];
  previous: [];
  next: [];
  'update:volume': [value: number];
  'toggle-mute': [];
}>();
const status = computed(() => {
  switch (props.phase) {
    case 'playing':
      return props.t('radio.playing');
    case 'paused':
      return props.t('radio.paused');
    case 'buffering':
      return props.t('radio.buffering');
    case 'resolving':
      return props.t('radio.resolving');
    case 'retrying':
      return props.t('radio.retrying');
    case 'error':
      return props.t('radio.failed');
    default:
      return props.t('radio.notPlaying');
  }
});
</script>

<template>
  <footer class="radio-player">
    <div class="radio-player-now">
      <MediaArtwork
        :src="station?.iconUrl"
        icon="radio"
        :size="40"
        fit="contain"
        eager
        :alt="station?.name ?? ''"
      />
      <span class="radio-player-text">
        <strong>{{ station?.name ?? t('radio.choose') }}</strong>
        <small>{{ status }}</small>
      </span>
    </div>
    <MediaTransport
      :phase="phase"
      :pending="navigationPending"
      :can-previous="canPrevious"
      :can-next="canNext"
      :t="t"
      @toggle="emit('toggle')"
      @previous="emit('previous')"
      @next="emit('next')"
    />
    <MediaVolume
      class="radio-player-volume"
      :volume="volume"
      :muted="muted"
      :t="t"
      compact
      @update:volume="emit('update:volume', $event)"
      @toggle-mute="emit('toggle-mute')"
    />
  </footer>
</template>

<style scoped>
.radio-player {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  border-top: 1px solid var(--meowv-os-divider);
  background: var(--meowv-os-raised);
}

.radio-player-now {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.radio-player-text {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.radio-player-text strong {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radio-player-text small {
  color: var(--text-muted);
  font-size: 11px;
}

.radio-player-volume {
  justify-self: end;
}

@container media-app (max-width: 620px) {
  .radio-player {
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 8px;
    padding-inline: 10px;
  }

  .radio-player-volume :deep(.media-volume-range) {
    width: 48px;
  }
}
</style>
