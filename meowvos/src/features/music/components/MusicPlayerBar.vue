<script setup lang="ts">
import { computed } from 'vue';
import {
  MediaArtwork,
  MediaArtworkBackground,
  MediaScrollingText,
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
  positionMs: number;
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
const repeatIcon = computed(() => (props.repeat === 'one' ? 'repeat-once' : 'repeat'));
const repeatLabel = computed(() => props.t(`music.repeat.${props.repeat}`));
</script>

<template>
  <footer class="music-player media-themed">
    <MediaArtworkBackground :src="item?.artwork" />
    <div class="music-player-now">
      <MediaArtwork
        :src="item?.artwork"
        icon="music"
        :size="50"
        :alt="item?.title ?? ''"
        eager
        smooth
      />
      <span class="music-player-text">
        <MediaScrollingText
          class="music-player-title"
          :text="item?.title ?? t('music.choose')"
          :animated="phase === 'playing'"
        />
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
        compact
        @update:volume="emit('update:volume', $event)"
        @toggle-mute="emit('toggle-mute')"
      />
    </div>
  </footer>
</template>

<style scoped>
.music-player {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(180px, 1.2fr) minmax(0, 1fr);
  align-items: center;
  gap: 14px;
  padding: 9px 16px;
  border-top: 1px solid var(--meowv-os-divider);
  background: var(--meowv-os-raised);
}

.music-player-now {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.music-player-text {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.music-player-title {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-player-text small {
  overflow: hidden;
  color: var(--media-secondary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  color: var(--meowv-os-accent);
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

@container media-app (max-width: 900px) {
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
</style>
