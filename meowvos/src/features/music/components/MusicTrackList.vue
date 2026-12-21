<script setup lang="ts">
import { computed } from 'vue';
import {
  MediaArtworkBackground,
  MediaArtwork,
  MediaContentState,
  mediaErrorMessage,
} from '@/features/media';
import { UiIcon } from '@/shared/icons';
import { MEDIA_PHASE_LABELS, type MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import { formatDuration } from '../format';
import { isTrackSelectable, type MusicTrack } from '../types';

const props = defineProps<{
  tracks: readonly MusicTrack[];
  daily?: MusicTrack;
  chart?: boolean;
  searchResults?: boolean;
  currentId: string | null;
  phase: MediaPhase;
  loading: boolean;
  error?: string;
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

const selectableCount = computed(() => props.tracks.filter(isTrackSelectable).length);

function isPlaying(track: MusicTrack): boolean {
  return track.id === props.currentId && props.phase === 'playing';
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
      <div
        class="music-tracks-head"
        :class="{ 'daily-head media-themed': daily, 'is-search': searchResults }"
      >
        <template v-if="daily">
          <MediaArtworkBackground widget :src="daily.coverUrl ?? undefined" />
          <MediaArtwork
            :src="daily.coverUrl ?? undefined"
            size="clamp(60px,10cqw,100px)"
            eager
            smooth
          />
          <strong>{{ daily.title }}</strong>
        </template>
        <span class="music-summary" :aria-live="searchResults ? 'polite' : undefined"
          ><template v-if="daily?.artists.length">{{ daily.artists.join(' / ') }} · </template
          >{{
            searchResults
              ? t('music.searchCount', { total: tracks.length, count: selectableCount })
              : t('music.trackCount', { count: tracks.length })
          }}</span
        >
        <button
          type="button"
          class="music-play-all"
          :disabled="!selectableCount"
          @click="emit('playAll')"
        >
          <UiIcon name="player-play-filled" :size="14" />
          {{ t(searchResults ? 'music.playSearchResults' : 'music.playAll') }}
        </button>
      </div>
      <ul class="music-track-list">
        <li v-for="(track, index) in tracks" :key="track.id">
          <button
            type="button"
            class="music-track media-row"
            :class="{ 'is-current': track.id === currentId }"
            :aria-current="track.id === currentId ? 'true' : undefined"
            :disabled="!isTrackSelectable(track) || undefined"
            :aria-label="
              track.title +
              ' · ' +
              (!isTrackSelectable(track)
                ? t(searchResults ? 'music.catalogUnavailable' : 'music.unavailable')
                : track.id === currentId && busy
                  ? t('media.cancel')
                  : isPlaying(track)
                    ? t('media.pause')
                    : t(track.id === currentId && phase === 'error' ? 'media.retry' : 'media.play'))
            "
            @click="isTrackSelectable(track) && emit('play', track)"
          >
            <span
              class="music-track-index"
              :class="{ ranked: chart && track.rank && track.rank <= 3 }"
            >
              <UiIcon v-if="track.id === currentId && busy" name="loader" :size="14" />
              <UiIcon v-else-if="isPlaying(track)" name="player-pause-filled" :size="14" />
              <UiIcon
                v-else-if="track.id === currentId && phase === 'error'"
                name="refresh"
                :size="15"
              />
              <UiIcon v-else-if="track.id === currentId" name="player-play-filled" :size="15" />
              <span v-else class="music-row-number">{{
                chart ? (track.rank ?? '–') : index + 1
              }}</span><UiIcon class="music-row-hover" name="player-play-filled" :size="14" />
            </span>
            <MediaArtwork
              :src="track.coverUrl ?? undefined"
              icon="music"
              :size="36"
              :alt="track.title"
            />
            <span class="media-row-copy">
              <strong>{{ track.title }}</strong>
              <small>
                <span
                  v-if="searchResults && !isTrackSelectable(track)"
                  :title="t('music.catalogUnavailable')"
                >
                  {{ t('music.unavailable') }} ·
                </span>
                {{ track.artists.join(' / ') || t('music.artistUnknown') }}
              </small>
            </span>
            <span class="music-track-album" :title="track.album ?? undefined">{{
              track.album
            }}</span>
            <span class="music-track-badge" :class="{ 'is-live': track.id === currentId }">{{
              statusOf(track)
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
  padding: 0 var(--media-inset) 16px;
}

.music-more {
  padding: 6px 16px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px;
  background: var(--meowv-os-control);
  color: var(--text);
  font-size: var(--text-caption-size);
  cursor: pointer;
}

.music-tracks-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px 2px;
  color: var(--text-secondary);
  font-size: var(--text-micro-size);
}

.music-tracks-head.is-search {
  flex-wrap: wrap;
}

.music-tracks-head small {
  margin-inline-start: auto;
  color: var(--media-secondary, var(--text-muted));
  font-size: var(--text-micro-size);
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
  font-size: var(--text-caption-size);
  cursor: pointer;
}

.daily-head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 4px 16px;
  padding: 16px;
  border-radius: 14px;
  color: var(--media-secondary);
  font-size: var(--text-caption-size);
}
.is-search .music-summary {
  white-space: normal;
}
.daily-head :deep(.media-artwork) {
  grid-row: 1/3;
}
.daily-head strong {
  align-self: end;
  font-size: var(--text-headline-size);
  color: var(--media-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.daily-head > span:not(.media-artwork) {
  align-self: start;
}
.daily-head .music-play-all {
  grid-column: 3;
  grid-row: 1/3;
  color: light-dark(white, #171b20);
  background: var(--media-ink);
  padding: 8px 14px;
}
.music-summary {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.is-search .music-summary {
  white-space: normal;
}
.daily-head :deep(.media-artwork) {
  box-shadow: 0 6px 16px #10132920;
}
.daily-head {
  background: var(--meowv-os-input-bg);
  overflow: hidden;
}
.daily-head .music-play-all:hover {
  opacity: 0.85;
}
.music-track:disabled {
  opacity: 0.6;
  cursor: default;
}
.music-track-index.ranked {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}
@container media-app (max-width:460px) {
  .daily-head {
    padding: 10px;
    gap: 4px 10px;
  }
  .daily-head strong {
    font-size: var(--text-body-size);
  }
  .daily-head .music-play-all {
    padding: 6px 10px;
  }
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

.music-track-index {
  display: grid;
  flex: none;
  place-items: center;
  width: 22px;
  color: var(--text-secondary);
  font-size: var(--text-micro-size);
  font-variant-numeric: tabular-nums;
}

.music-track.is-current .music-track-index {
  color: var(--text);
}

.music-track-album {
  flex: 0 1 22%;
  overflow: hidden;
  color: var(--text-secondary);
  font-size: var(--text-micro-size);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-track-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 5px;
  color: var(--text-muted);
  font-size: var(--text-micro-size);
}

.music-track-badge.is-live {
  color: var(--text);
}

.music-track-time {
  flex: none;
  width: 42px;
  color: var(--text-secondary);
  font-size: var(--text-micro-size);
  font-variant-numeric: tabular-nums;
  text-align: end;
}

.music-more {
  align-self: center;
  margin-top: 6px;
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
  font-size: var(--text-caption-size);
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
  .music-track {
    grid-template-columns: 24px 36px minmax(0, 1fr) 64px 44px;
  }
  .music-track-album {
    display: none;
  }
}
@container media-app (max-width:580px) {
  .music-track {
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
