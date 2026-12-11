<script setup lang="ts">
import { computed } from 'vue';
import { MediaArtwork } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import { formatDuration } from '../format';
import type { MusicTrack } from '../types';

const props = defineProps<{
  tracks: readonly MusicTrack[];
  currentId: string | null;
  phase: MediaPhase;
  loading: boolean;
  error?: string;
  partial?: boolean;
  hasMore: boolean;
  emptyLabel: string;
  t: Translate;
}>();
const emit = defineEmits<{
  play: [track: MusicTrack];
  playAll: [];
  more: [];
  retry: [];
}>();
const busy = computed(
  () => props.phase === 'resolving' || props.phase === 'buffering' || props.phase === 'retrying',
);

function isPlaying(track: MusicTrack): boolean {
  return track.id === props.currentId && (props.phase === 'playing' || props.phase === 'buffering');
}

function statusOf(track: MusicTrack): string | undefined {
  if (track.id !== props.currentId) return undefined;
  if (props.phase === 'playing') return props.t('radio.playing');
  if (props.phase === 'paused') return props.t('radio.paused');
  if (busy.value) return props.t('radio.buffering');
  return undefined;
}
</script>

<template>
  <div class="music-tracks">
    <p v-if="error && !tracks.length" class="music-state" role="status">
      {{ t('music.error.' + error) }}
      <button type="button" @click="emit('retry')">{{ t('music.retry') }}</button>
    </p>
    <p v-else-if="loading && !tracks.length" class="music-state" role="status">
      {{ t('music.loading') }}
    </p>
    <p v-else-if="!tracks.length" class="music-state" role="status">{{ emptyLabel }}</p>
    <template v-else>
      <div class="music-tracks-head">
        <span>{{ tracks.length }}</span>
        <button type="button" class="music-play-all" @click="emit('playAll')">
          <UiIcon name="player-play" :size="14" />
          {{ t('music.playAll') }}
        </button>
        <small v-if="partial">{{ t('music.partial') }}</small>
      </div>
      <ul class="music-track-list">
        <li v-for="(track, index) in tracks" :key="track.id">
          <button
            type="button"
            class="music-track"
            :class="{ 'is-current': track.id === currentId }"
            @click="emit('play', track)"
          >
            <span class="music-track-index">
              <UiIcon v-if="isPlaying(track)" name="player-pause" :size="14" />
              <span v-else>{{ index + 1 }}</span>
            </span>
            <MediaArtwork
              :src="track.coverUrl ?? undefined"
              icon="music"
              :size="36"
              :alt="track.title"
            />
            <span class="music-track-text">
              <strong>{{ track.title }}</strong>
              <small>{{ track.artists.join(' / ') || t('music.artistUnknown') }}</small>
            </span>
            <span class="music-track-album">{{ track.album }}</span>
            <span v-if="track.availability === 'unavailable'" class="music-track-badge">
              {{ t('music.unavailable') }}
            </span>
            <span v-else-if="statusOf(track)" class="music-track-badge is-live">{{
              statusOf(track)
            }}</span>
            <span class="music-track-time">{{
              formatDuration(track.durationMs, t('music.durationUnknown'))
            }}</span>
          </button>
        </li>
      </ul>
      <button
        v-if="hasMore"
        type="button"
        class="music-more"
        :disabled="loading"
        @click="emit('more')"
      >
        {{ loading ? t('music.loading') : t('music.loadMore') }}
      </button>
    </template>
  </div>
</template>

<style scoped>
.music-tracks {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 18px 16px;
}

.music-state {
  display: grid;
  place-items: center;
  gap: 10px;
  min-height: 180px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.music-state button,
.music-more {
  padding: 6px 16px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px;
  background: var(--meowv-os-control);
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
}

.music-tracks-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px 2px;
  color: var(--text-subtle);
  font-size: 11px;
}

.music-tracks-head small {
  margin-inline-start: auto;
  color: var(--meowv-os-warning);
}

.music-play-all {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-inline-start: auto;
  padding: 5px 12px;
  border: 0;
  border-radius: 999px;
  background: var(--meowv-os-control);
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
}

.music-tracks-head small + .music-play-all {
  margin-inline-start: 0;
}

.music-track-list {
  display: grid;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.music-track {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 50px;
  padding: 6px 8px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text);
  text-align: start;
  cursor: pointer;
}

.music-track:hover {
  background: var(--meowv-os-hover);
}

.music-track.is-current {
  background: var(--meowv-os-selected);
}

.music-track-index {
  display: grid;
  flex: none;
  place-items: center;
  width: 22px;
  color: var(--text-subtle);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.music-track.is-current .music-track-index {
  color: var(--meowv-os-accent);
}

.music-track-text {
  display: grid;
  flex: 1;
  gap: 1px;
  min-width: 0;
}

.music-track-text strong {
  overflow: hidden;
  font-size: 13px;
  font-weight: 550;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-track-text small {
  overflow: hidden;
  color: var(--text-subtle);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-track-album {
  flex: 0 1 22%;
  overflow: hidden;
  color: var(--text-subtle);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-track-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--meowv-os-control);
  color: var(--text-muted);
  font-size: 10px;
}

.music-track-badge.is-live {
  color: var(--meowv-os-accent);
}

.music-track-time {
  flex: none;
  width: 42px;
  color: var(--text-subtle);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: end;
}

.music-more {
  align-self: center;
  margin-top: 6px;
}

@media (max-width: 720px) {
  .music-track-album {
    display: none;
  }
}
</style>
