<script setup lang="ts">
import { MediaArtwork } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';
import { formatDuration } from '../format';
import type { MusicTrack } from '../types';

defineProps<{
  tracks: readonly MusicTrack[];
  currentId: string | null;
  t: Translate;
}>();
const emit = defineEmits<{ play: [index: number]; remove: [index: number]; clear: [] }>();
</script>

<template>
  <div class="music-queue">
    <header class="music-queue-head">
      <span>{{ t('music.queue') }}</span>
      <button v-if="tracks.length" type="button" @click="emit('clear')">
        {{ t('music.queueClear') }}
      </button>
    </header>
    <p v-if="!tracks.length" class="music-queue-empty">{{ t('music.queueEmpty') }}</p>
    <ul v-else>
      <li v-for="(track, index) in tracks" :key="track.id" class="music-queue-item">
        <button
          type="button"
          class="music-queue-play"
          :class="{ 'is-current': track.id === currentId }"
          @click="emit('play', index)"
        >
          <span class="music-queue-index">
            <UiIcon v-if="track.id === currentId" name="player-play" :size="13" />
            <span v-else>{{ index + 1 }}</span>
          </span>
          <MediaArtwork
            :src="track.coverUrl ?? undefined"
            icon="music"
            :size="32"
            :alt="track.title"
          />
          <span class="music-queue-text">
            <strong>{{ track.title }}</strong>
            <small>{{ track.artists.join(' / ') || t('music.artistUnknown') }}</small>
          </span>
          <span class="music-queue-time">
            {{ formatDuration(track.durationMs, t('music.durationUnknown')) }}
          </span>
        </button>
        <button
          type="button"
          class="music-queue-remove"
          :aria-label="t('music.removeTrack')"
          @click="emit('remove', index)"
        >
          <UiIcon name="close" :size="14" />
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.music-queue {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 18px 16px;
}

.music-queue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px;
  color: var(--text-subtle);
  font-size: 11px;
}

.music-queue-head button {
  padding: 4px 10px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 11px;
  cursor: pointer;
}

.music-queue-empty {
  display: grid;
  place-items: center;
  min-height: 160px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
}

.music-queue ul {
  display: grid;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.music-queue-item {
  display: flex;
  align-items: center;
  gap: 4px;
}

.music-queue-play {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 5px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  text-align: start;
  cursor: pointer;
}

.music-queue-play:hover {
  background: var(--meowv-os-hover);
}

.music-queue-play.is-current {
  background: var(--meowv-os-selected);
}

.music-queue-index {
  display: grid;
  flex: none;
  place-items: center;
  width: 20px;
  color: var(--text-subtle);
  font-size: 11px;
}

.music-queue-text {
  display: grid;
  flex: 1;
  gap: 1px;
  min-width: 0;
}

.music-queue-text strong {
  overflow: hidden;
  font-size: 12px;
  font-weight: 550;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-queue-text small {
  overflow: hidden;
  color: var(--text-subtle);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-queue-time {
  flex: none;
  color: var(--text-subtle);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.music-queue-remove {
  display: grid;
  flex: none;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text-subtle);
  cursor: pointer;
  opacity: 0;
}

.music-queue-item:hover .music-queue-remove,
.music-queue-remove:focus-visible {
  opacity: 1;
}

.music-queue-remove:hover {
  background: var(--meowv-os-hover);
  color: var(--text);
}
</style>
