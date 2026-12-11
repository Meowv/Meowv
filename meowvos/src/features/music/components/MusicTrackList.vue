<script setup lang="ts">
import { computed } from 'vue';
import { MediaArtwork, MediaContentState, mediaErrorMessage } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import { MEDIA_PHASE_LABELS, type MediaPhase } from '@/domain/media';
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
  return props.t(MEDIA_PHASE_LABELS[props.phase]);
}
</script>

<template>
  <div class="music-tracks">
    <MediaContentState
      v-if="!tracks.length"
      :kind="error ? 'error' : loading ? 'loading' : 'empty'"
      :title="
        error ? mediaErrorMessage('music', error, t) : loading ? t('music.loading') : emptyLabel
      "
      :action-label="error ? t('music.retry') : undefined"
      @action="emit('retry')"
    />
    <template v-else>
      <div class="music-tracks-head">
        <span>{{ t('music.trackCount', { count: tracks.length }) }}</span>
        <button
          type="button"
          class="music-play-all"
          :disabled="!tracks.some((track) => track.availability !== 'unavailable')"
          @click="emit('playAll')"
        >
          <UiIcon name="player-play" :size="14" />
          {{ t('music.playAll') }}
        </button>
        <small v-if="partial">{{ t('music.partial') }}</small>
      </div>
      <div class="music-column-head" aria-hidden="true">
        <span>#</span><span></span><span>{{ t('music.track') }}</span
        ><span class="music-track-album">{{ t('music.album') }}</span
        ><span class="music-track-badge"></span
        ><span class="music-track-time">{{ t('music.duration') }}</span>
      </div>
      <ul class="music-track-list">
        <li v-for="(track, index) in tracks" :key="track.id">
          <button
            type="button"
            class="music-track"
            :class="{ 'is-current': track.id === currentId }"
            :aria-current="track.id === currentId ? 'true' : undefined"
            :aria-disabled="track.availability === 'unavailable' || undefined"
            :aria-label="
              track.title +
              ' · ' +
              (track.availability === 'unavailable'
                ? t('music.unavailable')
                : track.id === currentId && busy
                  ? t('media.cancel')
                  : isPlaying(track)
                    ? t('media.pause')
                    : t(track.id === currentId && phase === 'error' ? 'media.retry' : 'media.play'))
            "
            @click="track.availability !== 'unavailable' && emit('play', track)"
          >
            <span class="music-track-index">
              <UiIcon v-if="track.id === currentId && busy" name="loader" :size="14" />
              <UiIcon v-else-if="isPlaying(track)" name="player-pause" :size="14" />
              <span v-else class="music-row-number">{{ track.rank ?? index + 1 }}</span><UiIcon
                class="music-row-hover"
                name="player-play"
                :size="14"
              />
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
            <span class="music-track-album" :title="track.album ?? undefined">{{
              track.album
            }}</span>
            <span class="music-track-badge" :class="{ 'is-live': track.id === currentId }">{{
              track.availability === 'unavailable' ? t('music.unavailable') : statusOf(track)
            }}</span>
            <span class="music-track-time">{{
              formatDuration(track.durationMs, t('music.durationUnknown'))
            }}</span>
          </button>
        </li>
      </ul>
      <p v-if="error" class="music-inline-error" role="status">
        {{ mediaErrorMessage('music', error, t) }}
        <button type="button" @click="hasMore ? emit('more') : emit('retry')">
          {{ t('music.retry') }}
        </button>
      </p>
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
  margin-inline-start: 0;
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
  display: grid;
  grid-template-columns: 24px 36px minmax(0, 1.8fr) minmax(0, 1fr) 64px 44px;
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
  box-shadow: inset 2px 0 var(--meowv-os-accent);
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

.music-column-head {
  display: grid;
  grid-template-columns: 24px 36px minmax(0, 1.8fr) minmax(0, 1fr) 64px 44px;
  align-items: center;
  gap: 10px;
  padding: 4px 8px;
  color: var(--text-muted);
  font-size: 10px;
  border-bottom: 1px solid var(--meowv-os-divider);
}
.music-column-head .music-track-badge {
  background: transparent;
}
.music-row-hover {
  display: none;
}
.music-track-badge {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.music-track-badge:empty {
  padding: 0;
  background: transparent;
}
.music-inline-error {
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
}
.music-inline-error button {
  border: 0;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  text-decoration: underline;
}
@media (hover: hover) and (pointer: fine) {
  .music-track:hover .music-row-number {
    display: none;
  }
  .music-track:hover .music-row-hover {
    display: block;
  }
}
@container media-app (max-width:850px) {
  .music-track,
  .music-column-head {
    grid-template-columns: 24px 36px minmax(0, 1fr) 64px 44px;
  }
  .music-track-album {
    display: none;
  }
}
@container media-app (max-width:580px) {
  .music-track,
  .music-column-head {
    grid-template-columns: 20px 36px minmax(0, 1fr) 44px;
  }
  .music-track-badge {
    display: none;
  }
  .music-tracks {
    padding-inline: 10px;
  }
}

.music-track {
  transition: background-color 120ms ease;
}
.music-play-all:disabled {
  opacity: 0.45;
  cursor: default;
}
.music-track:hover .music-track-index > svg:not(.music-row-hover) ~ .music-row-hover {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .music-track {
    transition: none;
  }
}
</style>
