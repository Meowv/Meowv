<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetCardProps } from '../contract';
import { MediaArtwork, useMediaStore } from '@/features/media';
import { MEDIA_PHASE_LABELS, type MediaItem } from '@/domain/media';
import { UiIcon } from '@/shared/icons';

const props = defineProps<WidgetCardProps>();
const emit = defineEmits<{ 'open-app': [windowId: string] }>();
const media = useMediaStore();

const sample = computed<MediaItem>(() => ({
  source: 'music',
  id: 'preview',
  title: props.t('media.sample.music'),
  subtitle: props.t('media.sample.musicSubtitle'),
  live: false,
}));

const current = computed<MediaItem | null>(() => {
  if (props.preview) return sample.value;
  return media.item?.source === 'music' ? media.item : null;
});
const phase = computed(() => (props.preview ? 'paused' : media.phase));
const busy = computed(
  () => phase.value === 'resolving' || phase.value === 'buffering' || phase.value === 'retrying',
);
const playing = computed(() => phase.value === 'playing' || phase.value === 'buffering');
const status = computed(() =>
  current.value ? props.t(MEDIA_PHASE_LABELS[phase.value]) : props.t('widget.music.idle'),
);
const progress = computed(() => {
  if (props.preview || !media.seekable || !media.durationMs) return null;
  return Math.min(1, media.positionMs / media.durationMs);
});

function open() {
  if (!props.preview) emit('open-app', 'music');
}

function toggle() {
  if (props.preview) return;
  if (!current.value) {
    open();
    return;
  }
  void media.toggle();
}

function next() {
  if (props.preview) return;
  if (!current.value) {
    open();
    return;
  }
  void media.next();
}
</script>

<template>
  <div class="music-widget" :class="`music-widget--${size}`">
    <button
      type="button"
      class="music-widget-art"
      :aria-label="t('widget.music.open')"
      @click.stop="open"
    >
      <MediaArtwork :src="current?.artwork" icon="music" :size="size === 'mini' ? 34 : 48" />
    </button>
    <div v-if="size !== 'mini'" class="music-widget-text">
      <strong>{{ current?.title ?? t('widget.music') }}</strong>
      <small>{{ current?.subtitle ?? status }}</small>
      <small v-if="current" class="music-widget-status">{{ status }}</small>
    </div>
    <div class="music-widget-actions">
      <button
        type="button"
        class="music-widget-button"
        :aria-label="playing ? t('media.pause') : t('media.play')"
        @click.stop="toggle"
      >
        <UiIcon
          :name="busy ? 'loader' : playing ? 'player-pause' : 'player-play'"
          :size="size === 'mini' ? 16 : 18"
          :class="{ 'music-widget-spin': phase === 'resolving' }"
        />
      </button>
      <button
        v-if="size !== 'mini'"
        type="button"
        class="music-widget-button"
        :aria-label="t('media.next')"
        @click.stop="next"
      >
        <UiIcon name="player-skip-forward" :size="16" />
      </button>
    </div>
    <span v-if="progress !== null" class="music-widget-progress" aria-hidden="true">
      <span :style="{ width: progress * 100 + '%' }" />
    </span>
  </div>
</template>

<style scoped>
.music-widget {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 100%;
  padding: 10px;
  min-width: 0;
}

.music-widget--mini {
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  padding: 6px;
}

.music-widget--medium {
  align-items: flex-start;
  flex-wrap: wrap;
}

.music-widget-art {
  display: grid;
  place-items: center;
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.music-widget-text {
  display: grid;
  flex: 1;
  gap: 1px;
  min-width: 0;
}

.music-widget-text strong {
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-widget-text small {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.music-widget--medium .music-widget-text {
  margin-top: 2px;
}

.music-widget--medium .music-widget-actions {
  width: 100%;
  justify-content: flex-end;
}

.music-widget-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 2px;
}

.music-widget-button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 999px;
  background: var(--meowv-os-control);
  color: var(--text);
  cursor: pointer;
}

.music-widget--mini .music-widget-button {
  width: 24px;
  height: 24px;
}

.music-widget-progress {
  position: absolute;
  inset-inline: 10px;
  bottom: 6px;
  height: 2px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--meowv-os-divider);
}

.music-widget-progress span {
  display: block;
  height: 100%;
  background: var(--meowv-os-accent);
}

.music-widget {
  position: relative;
}

.music-widget-spin {
  animation: music-widget-spin 900ms linear infinite;
}

@keyframes music-widget-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .music-widget-spin {
    animation: none;
  }
}
</style>
