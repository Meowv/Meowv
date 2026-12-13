<script setup lang="ts">
import { computed } from 'vue';
import {
  MediaArtwork,
  MediaArtworkBackground,
  mediaErrorMessage,
  MediaTransport,
  MediaVolume,
} from '@/features/media';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import { stationSubtitle } from '../format';
import type { RadioStation } from '../services/directory';

const props = defineProps<{
  station: RadioStation | null;
  phase: MediaPhase;
  errorCode?: string;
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
  if (props.errorCode) return mediaErrorMessage('radio', props.errorCode, props.t);
  switch (props.phase) {
    case 'playing':
      return [props.station && stationSubtitle(props.station), props.t('media.live')]
        .filter(Boolean)
        .join(' · ');
    case 'paused':
      return [props.station && stationSubtitle(props.station), props.t('radio.paused')]
        .filter(Boolean)
        .join(' · ');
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
  <footer class="radio-player media-player media-themed">
    <MediaArtworkBackground widget :src="station?.iconUrl" live />
    <div class="media-player-now">
      <MediaArtwork
        :src="station?.iconUrl"
        icon="radio"
        :size="46"
        fit="contain"
        eager
        smooth
        :alt="station?.name ?? ''"
      />
      <span class="media-player-copy">
        <strong :title="station?.name">{{ station?.name ?? t('radio.choose') }}</strong>
        <small role="status">{{ status }}</small>
      </span>
    </div>
    <MediaTransport
      source="radio"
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
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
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
@container media-app (max-width:440px) {
  .radio-player {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .radio-player-volume {
    grid-column: 1/-1;
    justify-self: stretch;
  }
  .radio-player-volume :deep(input) {
    flex: 1;
  }
}
</style>
