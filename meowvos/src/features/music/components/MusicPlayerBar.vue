<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from 'vue';
import PickerPopover from '@/shared/ui/PickerPopover.vue';
import {
  useMediaSource,
  MediaArtwork,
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
  repeat: [mode: RepeatMode];
  toggleShuffle: [];
  view: [view: 'feed' | 'queue' | 'lyrics'];
}>();
const { positionMs } = useMediaSource('music');
const anchor = useTemplateRef<HTMLButtonElement>('anchor');
const open = ref(false);
const id = useId();
const repeats = {
  off: 'music.loop.off',
  all: 'music.repeat.all',
  one: 'music.repeat.one',
} as const;
const orderIcon = computed(() => (props.shuffle ? 'shuffle' : 'play-sequential'));
const modeIcon = computed(() =>
  props.repeat === 'one' ? 'repeat-once' : props.repeat === 'all' ? 'repeat' : orderIcon.value,
);
const modeLabel = computed(() =>
  [
    props.t('music.mode'),
    props.t(props.shuffle ? 'music.shuffle' : 'music.repeat.off'),
    props.t(repeats[props.repeat]),
  ].join(' · '),
);
const statusPhases: MediaPhase[] = ['resolving', 'buffering', 'retrying', 'error'];
const copy = computed(() =>
  props.errorCode
    ? mediaErrorMessage('music', props.errorCode, props.t)
    : [
        props.item?.subtitle,
        statusPhases.includes(props.phase)
          ? props.t('media.status.' + props.phase)
          : undefined,
      ]
        .filter(Boolean)
        .join(' · '),
);
function close(restore: boolean) {
  open.value = false;
  if (restore) anchor.value?.focus({ preventScroll: true });
}
</script>

<template>
  <footer class="music-player media-player media-themed">
    <button
      type="button"
      class="media-player-now"
      :title="t('music.lyrics')"
      :aria-label="t('music.lyrics')"
      :aria-pressed="view === 'lyrics'"
      @click="emit('view', view === 'lyrics' ? 'feed' : 'lyrics')"
    >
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
        <small v-if="copy" role="status">{{ copy }}</small>
      </span>
    </button>

    <div class="music-player-center">
      <div class="music-player-controls">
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
        ref="anchor"
        class="music-player-mode"
        type="button"
        :title="modeLabel"
        :aria-label="modeLabel"
        aria-haspopup="dialog"
        :aria-expanded="open"
        :aria-controls="id"
        @click="open = !open"
      >
        <UiIcon :name="modeIcon" :size="18" />
      </button>
      <PickerPopover
        v-if="anchor"
        :id="id"
        :anchor="anchor"
        :open="open"
        :label="t('music.mode')"
        focus-panel
        @close="close"
      >
        <div class="music-modes">
          <span>{{ t('music.order') }}</span>
          <button
            v-for="random in [false, true]"
            :key="String(random)"
            type="button"
            :aria-pressed="random === shuffle"
            @click="random !== shuffle && emit('toggleShuffle')"
          >
            <UiIcon :name="random ? 'shuffle' : 'play-sequential'" :size="17" />{{
              t(random ? 'music.shuffle' : 'music.repeat.off')
            }}<UiIcon v-if="random === shuffle" name="confirm" :size="15" />
          </button>
          <span>{{ t('music.loop') }}</span>
          <button
            v-for="(label, mode) in repeats"
            :key="mode"
            type="button"
            :aria-pressed="mode === repeat"
            @click="emit('repeat', mode)"
          >
            <UiIcon
              :name="mode === 'off' ? 'remove' : mode === 'all' ? 'repeat' : 'repeat-once'"
              :size="17"
            />{{ t(label) }}<UiIcon v-if="mode === repeat" name="confirm" :size="15" />
          </button>
        </div>
      </PickerPopover>
      <button
        type="button"
        class="music-player-mode"
        :class="{ 'is-active': view === 'lyrics' }"
        :title="t('music.lyrics')"
        :aria-label="t('music.lyrics')"
        :aria-pressed="view === 'lyrics'"
        @click="emit('view', view === 'lyrics' ? 'feed' : 'lyrics')"
      >
        <UiIcon name="lyrics" :size="18" />
      </button>
      <button
        type="button"
        class="music-player-mode"
        :class="{ 'is-active': view === 'queue' }"
        :title="t('music.queue')"
        :aria-label="t('music.queue')"
        :aria-pressed="view === 'queue'"
        @click="emit('view', view === 'queue' ? 'feed' : 'queue')"
      >
        <UiIcon name="playlist" :size="18" />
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
  grid-template-columns: minmax(0, 1fr) minmax(174px, 1.05fr) minmax(0, 1fr);
}
.media-player-now {
  margin: -4px;
  padding: 4px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-out);
}
.media-player-now:hover {
  background: var(--meowv-os-hover);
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
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 9px;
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

@container media-app (max-width: 739px) {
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
.music-modes {
  display: grid;
  gap: 2px;
  min-width: 176px;
  color: var(--text);
}
.music-modes span {
  font-size: var(--text-micro-size);
  color: var(--text-muted);
  padding: 6px 10px 3px;
}
.music-modes button {
  display: grid;
  grid-template-columns: 18px 1fr 16px;
  align-items: center;
  text-align: start;
  gap: 10px;
  font-size: var(--text-control-size);
  background: none;
  color: inherit;
  border: 0;
  cursor: pointer;
  border-radius: 8px;
  padding: 7px 10px;
}
.music-modes button:hover,
.music-modes button:focus-visible,
.music-player-mode[aria-expanded='true'] {
  background: var(--meowv-os-hover);
}
@container media-app (max-width:460px) {
  .music-player-side {
    gap: 0;
  }
  .music-player-mode {
    width: 28px;
  }
  .music-player-volume :deep(input) {
    width: 52px;
  }
}
</style>
