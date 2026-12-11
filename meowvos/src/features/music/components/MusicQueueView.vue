<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { MediaArtwork, MediaContentState } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';
import type { MediaPhase } from '@/domain/media';
import { formatDuration } from '../format';
import type { MusicTrack } from '../types';
const props = defineProps<{
  tracks: readonly MusicTrack[];
  currentId: string | null;
  phase: MediaPhase;
  t: Translate;
}>();
const emit = defineEmits<{
  play: [index: number];
  remove: [index: number];
  clear: [];
  browse: [];
}>();
const root = ref<HTMLElement>();
const heading = ref<HTMLElement>();
const nowIndex = computed(() => props.tracks.findIndex((track) => track.id === props.currentId));
const now = computed(() => props.tracks[nowIndex.value]);
const remaining = computed(() =>
  props.tracks
    .map((track, index) => ({ track, index }))
    .filter(({ track }) => track.id !== props.currentId),
);
async function remove(index: number) {
  emit('remove', index);
  await nextTick();
  const buttons = root.value?.querySelectorAll<HTMLButtonElement>('[data-queue-play]');
  if (buttons?.length) buttons[Math.min(index, buttons.length - 1)]?.focus({ preventScroll: true });
  else heading.value?.focus({ preventScroll: true });
}
</script>
<template>
  <div ref="root" class="music-queue">
    <section v-if="now" class="music-queue-now">
      <p>{{ t('music.nowPlaying') }}</p>
      <button type="button" class="music-queue-play is-current" @click="emit('play', nowIndex)">
        <MediaArtwork :src="now.coverUrl ?? undefined" icon="music" :size="38" eager />
        <span class="music-queue-text"
          ><strong>{{ now.title }}</strong
          ><small>{{ now.artists.join(' / ') || t('music.artistUnknown') }}</small></span
        >
        <small>{{ t('media.status.' + phase) }}</small>
      </button>
    </section>
    <header class="music-queue-head">
      <span ref="heading" tabindex="-1">{{
        t('music.queueOther', { count: remaining.length })
      }}</span>
      <button v-if="remaining.length" type="button" @click="emit('clear')">
        {{ t('music.queueClear') }}
      </button>
    </header>
    <MediaContentState
      v-if="!tracks.length"
      kind="empty"
      :title="t('music.queueEmpty')"
      :action-label="t('music.browse')"
      @action="emit('browse')"
    />
    <ul v-else>
      <li v-for="{ track, index } in remaining" :key="track.id" class="music-queue-item">
        <button type="button" class="music-queue-play" data-queue-play @click="emit('play', index)">
          <span class="music-queue-index">{{ index + 1 }}</span><MediaArtwork
            :src="track.coverUrl ?? undefined"
            icon="music"
            :size="36"
          />
          <span class="music-queue-text"
            ><strong>{{ track.title }}</strong
            ><small>{{ track.artists.join(' / ') || t('music.artistUnknown') }}</small></span
          >
          <span class="music-queue-time">{{
            formatDuration(track.durationMs, t('music.durationUnknown'))
          }}</span>
        </button>
        <button
          type="button"
          class="music-queue-remove"
          :aria-label="t('music.removeNamedTrack', { title: track.title })"
          @click="remove(index)"
        >
          <UiIcon name="close" :size="14" />
        </button>
      </li>
    </ul>
  </div>
</template>
<style scoped>
.music-queue {
  display: grid;
  gap: 10px;
  padding: 0 18px 16px;
}
.music-queue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px;
  color: var(--text-muted);
  font-size: 11px;
}
.music-queue-head button {
  padding: 5px 10px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px;
  color: var(--text-secondary);
  background: transparent;
  cursor: pointer;
}
.music-queue-now p {
  margin: 0 6px 8px;
  color: var(--text-muted);
  font-size: 11px;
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
  width: 100%;
  min-width: 0;
  min-height: 50px;
  padding: 6px 8px;
  border: 0;
  border-radius: 9px;
  color: var(--text);
  text-align: start;
  background: transparent;
  cursor: pointer;
}
.music-queue-play:hover {
  background: var(--meowv-os-hover);
}
.music-queue-play.is-current {
  background: var(--meowv-os-selected);
}
.music-queue-play > small {
  color: var(--text-muted);
  font-size: 11px;
}
.music-queue-index {
  flex: none;
  width: 20px;
  color: var(--text-muted);
  font-size: 11px;
}
.music-queue-text {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 1px;
}
.music-queue-text strong,
.music-queue-text small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.music-queue-text strong {
  font-size: 13px;
  font-weight: 550;
}
.music-queue-text small,
.music-queue-time {
  color: var(--text-muted);
  font-size: 11px;
}
.music-queue-time {
  font-variant-numeric: tabular-nums;
}
.music-queue-remove {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  color: var(--text-muted);
  background: transparent;
  cursor: pointer;
}
.music-queue-remove:hover {
  background: var(--meowv-os-hover);
  color: var(--text);
}
@media (hover: hover) and (pointer: fine) {
  .music-queue-remove {
    opacity: 0;
  }
  .music-queue-item:hover .music-queue-remove,
  .music-queue-item:focus-within .music-queue-remove {
    opacity: 1;
  }
}
@container media-app (max-width:580px) {
  .music-queue {
    padding-inline: 10px;
  }
}
</style>
