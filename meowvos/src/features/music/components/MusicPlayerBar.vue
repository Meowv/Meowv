<script setup lang="ts">
import { computed } from 'vue';
import {
  useMediaSource,
  MediaArtwork,
  MediaArtworkBackground,
  mediaErrorMessage,
  MediaTransport,
  MediaVolume,
  MediaProgress,
} from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { MediaItem, MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { RepeatMode } from '../queue';

const props = defineProps<{
  item: MediaItem | null;
  phase: MediaPhase;
  errorCode?: string;

  durationMs: number | null;
  seekable: boolean;
  navigationPending?: 'previous' | 'next' | null;
  canPrevious: boolean;
  canNext: boolean;
  volume: number;
  muted: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  view: 'feed' | 'queue' | 'lyrics';
  t: Translate;
}>();
const emit = defineEmits<{
  toggle: [];
  previous: [];
  next: [];
  seek: [position: number];
  'update:volume': [value: number];
  'toggle-mute': [];
  cycleRepeat: [];
  toggleShuffle: [];
  view: [view: 'feed' | 'queue' | 'lyrics'];
}>();
const { positionMs } = useMediaSource('music');
const repeatIcon = computed(() => (props.repeat === 'one' ? 'repeat-once' : 'repeat'));
const repeatLabel = computed(() => props.t(`music.repeat.${props.repeat}`));
</script>

<template>
  <footer class="music-player media-player media-themed">
    <MediaArtworkBackground widget :src="item?.artwork" />
    <div class="media-player-now">
      <MediaArtwork
        :src="item?.artwork"
        icon="music"
        :size="50"
        :alt="item?.title ?? ''"
        eager
        smooth
      />
      <span class="media-player-copy">
        <strong :title="item?.title">{{ item?.title ?? t('music.choose') }}</strong>
        <small role="status">{{
          errorCode
            ? mediaErrorMessage('music', errorCode, t)
            : [item?.subtitle, phase === 'playing' ? undefined : t('media.status.' + phase)]
                .filter(Boolean)
                .join(' · ')
        }}</small>
      </span>
    </div>

    <div class="music-player-center">
      <div class="music-player-controls">
        <button
          type="button"
          class="music-player-mode"
          :class="{ 'is-active': shuffle }"
          :aria-label="t('music.shuffle')"
          :aria-pressed="shuffle"
          @click="emit('toggleShuffle')"
        >
          <UiIcon name="shuffle" :size="15" />
        </button>
        <MediaTransport
          source="music"
          :phase="phase"
          :pending="navigationPending"
          :can-previous="canPrevious"
          :can-next="canNext"
          :t="t"
          @toggle="emit('toggle')"
          @previous="emit('previous')"
          @next="emit('next')"
        />
        <button
          type="button"
          class="music-player-mode"
          :class="{ 'is-active': repeat !== 'off' }"
          :aria-label="repeatLabel"
          :title="repeatLabel"
          :aria-pressed="repeat !== 'off'"
          @click="emit('cycleRepeat')"
        >
          <UiIcon :name="repeatIcon" :size="15" />
        </button>
      </div>
      <MediaProgress
        :item-id="item ? item.source + ':' + item.id : null"
        :position-ms="positionMs"
        :duration-ms="durationMs"
        :seekable="seekable"
        :t="t"
        @seek="emit('seek', $event)"
      />
    </div>

    <div class="music-player-side">
      <button
        type="button"
        class="music-player-mode"
        :class="{ 'is-active': view === 'lyrics' }"
        :aria-label="t('music.lyrics')"
        :aria-pressed="view === 'lyrics'"
        @click="emit('view', view === 'lyrics' ? 'feed' : 'lyrics')"
      >
        <UiIcon name="file-text" :size="15" />
      </button>
      <button
        type="button"
        class="music-player-mode"
        :class="{ 'is-active': view === 'queue' }"
        :aria-label="t('music.queue')"
        :aria-pressed="view === 'queue'"
        @click="emit('view', view === 'queue' ? 'feed' : 'queue')"
      >
        <UiIcon name="playlist" :size="15" />
      </button>
      <MediaVolume
        class="music-player-volume"
        :volume="volume"
        :muted="muted"
        :t="t"
        @update:volume="emit('update:volume', $event)"
        @toggle-mute="emit('toggle-mute')"
      />
    </div>
  </footer>
</template>

<style scoped>
.music-player {
  grid-template-columns: minmax(0, 1fr) minmax(198px, 1.45fr) minmax(0, 1fr);
}
.music-player-center {
  display: grid;
  gap: 2px;
  justify-items: center;
  min-width: 0;
}

.music-player-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}

.music-player-mode {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--media-secondary);
  cursor: pointer;
}

.music-player-mode:hover {
  background: var(--meowv-os-hover);
  color: var(--media-ink);
}

.music-player-mode.is-active {
  color: var(--media-ink);
  background: var(--media-button);
}

.music-player-side {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  min-width: 0;
}

.music-player-volume {
  margin-inline-start: 6px;
}

@container media-app (max-width: 569px) {
  .music-player {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .music-player-center {
    order: 3;
    grid-column: 1 / -1;
  }

  .music-player {
    gap: 6px 12px;
  }
}
@container media-app (max-width:740px) {
  .music-player-volume :deep(input) {
    width: clamp(65px, 12cqw, 90px);
  }
}
@container media-app (max-width:420px) {
  .music-player-volume {
    margin: 0;
  }
  .media-player-now :deep(.media-artwork) {
    max-width: 36px;
    max-height: 36px;
  }
}
</style>
