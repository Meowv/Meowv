<script setup lang="ts">
import { computed } from 'vue';
import { MediaArtwork, MediaTransport, MediaVolume } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { MediaItem, MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import { formatDuration } from '../format';
import type { RepeatMode } from '../queue';

const props = defineProps<{
  item: MediaItem | null;
  phase: MediaPhase;
  positionMs: number;
  durationMs: number | null;
  seekable: boolean;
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
const progressMax = computed(() => props.durationMs ?? 0);
const progressValue = computed(() => Math.min(props.positionMs, progressMax.value));
const showProgress = computed(() => !!props.item && !props.item.live && !!progressMax.value);
const repeatIcon = computed(() => (props.repeat === 'one' ? 'repeat-once' : 'repeat'));
const repeatLabel = computed(() => props.t(`music.repeat.${props.repeat}`));
</script>

<template>
  <footer class="music-player">
    <div class="music-player-now">
      <MediaArtwork :src="item?.artwork" icon="music" :size="44" :alt="item?.title ?? ''" />
      <span class="music-player-text">
        <strong>{{ item?.title ?? t('music.title') }}</strong>
        <small>{{ item?.subtitle ?? t('media.idle') }}</small>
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
          @click="emit('cycleRepeat')"
        >
          <UiIcon :name="repeatIcon" :size="15" />
        </button>
      </div>
      <div class="music-player-progress">
        <span>{{
          formatDuration(showProgress ? positionMs : null, t('music.durationUnknown'))
        }}</span>
        <input
          v-if="showProgress && seekable"
          type="range"
          min="0"
          :max="progressMax"
          step="1000"
          :value="progressValue"
          :aria-label="t('media.seek')"
          @input="emit('seek', Number(($event.target as HTMLInputElement).value))"
        />
        <span v-else class="music-player-progress-static" />
        <span>{{ formatDuration(durationMs, t('music.durationUnknown')) }}</span>
      </div>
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
  grid-template-columns: minmax(0, 1fr) minmax(220px, 1.2fr) minmax(0, 1fr);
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

.music-player-text strong {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-player-text small {
  overflow: hidden;
  color: var(--text-muted);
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
  color: var(--text-muted);
  cursor: pointer;
}

.music-player-mode:hover {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.music-player-mode.is-active {
  color: var(--meowv-os-accent);
}

.music-player-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  color: var(--text-subtle);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.music-player-progress input {
  flex: 1;
  min-width: 60px;
  accent-color: var(--meowv-os-accent);
  cursor: pointer;
}

.music-player-progress-static {
  flex: 1;
  height: 3px;
  border-radius: 999px;
  background: var(--meowv-os-divider);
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

@media (max-width: 720px) {
  .music-player {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .music-player-center {
    order: 3;
    grid-column: 1 / -1;
  }

  .music-player-volume {
    display: none;
  }
}
</style>
