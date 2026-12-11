<script setup lang="ts">
import { computed } from 'vue';
import type { ControlSize } from '@/domain/controlCenter';
import { MEDIA_PHASE_LABELS, type MediaItem, type MediaSource } from '@/domain/media';
import { useMediaStore } from '../store';
import MediaArtwork from './MediaArtwork.vue';
import MediaTransport from './MediaTransport.vue';
import MediaVolume from './MediaVolume.vue';
import type { Translate } from '@/i18n';

const props = defineProps<{
  source: MediaSource;
  size: ControlSize;
  t: Translate;
  preview?: boolean;
  openApp?: () => void;
}>();

const media = useMediaStore();

const sample = computed<MediaItem>(() => ({
  source: props.source,
  id: 'preview',
  title: props.t(props.source === 'radio' ? 'media.sample.radio' : 'media.sample.music'),
  subtitle: props.t(
    props.source === 'radio' ? 'media.sample.radioSubtitle' : 'media.sample.musicSubtitle',
  ),
  live: props.source === 'radio',
}));

const item = computed(() => (props.preview ? sample.value : media.item));
const current = computed(() => (item.value?.source === props.source ? item.value : null));
const phase = computed(() => (props.preview ? 'paused' : media.phase));
const status = computed(() => {
  if (!current.value) return props.t('media.idle');
  if (!props.preview && media.errorCode) return props.t('media.errorShort');
  return props.t(MEDIA_PHASE_LABELS[phase.value]);
});
const showProgress = computed(
  () =>
    props.source === 'music' &&
    !props.preview &&
    !!media.durationMs &&
    media.seekable &&
    !!current.value,
);
const progressMax = computed(() => media.durationMs ?? 0);
const progressValue = computed(() => Math.min(media.positionMs, progressMax.value));

function open() {
  if (props.preview) return;
  props.openApp?.();
}

function toggle() {
  if (props.preview) return;
  if (media.item?.source !== props.source) {
    open();
    return;
  }
  void media.toggle();
}

function previous() {
  if (!props.preview) void media.previous();
}

function next() {
  if (!props.preview) void media.next();
}

function seek(event: Event) {
  if (!showProgress.value) return;
  media.seek(Number((event.target as HTMLInputElement).value));
}
</script>

<template>
  <div
    class="media-control"
    :class="[`media-control--${size}`, { 'media-control--idle': !current }]"
  >
    <button
      type="button"
      class="media-control-info"
      :aria-label="t('media.openApp')"
      :disabled="preview"
      @click.stop="open"
    >
      <MediaArtwork
        :src="current?.artwork"
        :icon="source"
        :size="size === '2x2' ? 44 : 56"
        :alt="current?.title ?? ''"
      />
      <span class="media-control-text">
        <strong>{{
          current?.title ?? t(source === 'radio' ? 'controlCenter.radio' : 'controlCenter.music')
        }}</strong>
        <small>{{ current?.subtitle ?? status }}</small>
        <small v-if="current" class="media-control-status">{{ status }}</small>
      </span>
    </button>

    <div class="media-control-actions">
      <MediaTransport
        :phase="phase"
        :can-previous="!preview && media.canPrevious && !!current"
        :can-next="!preview && media.canNext && !!current"
        :size="size === '4x2' ? 'regular' : 'compact'"
        :t="t"
        @previous="previous"
        @next="next"
        @toggle="toggle"
      />
      <MediaVolume
        v-if="size === '4x2'"
        class="media-control-volume"
        :volume="preview ? 0.7 : media.volume"
        :muted="preview ? false : media.muted"
        :t="t"
        compact
        @update:volume="(value) => !preview && media.setVolume(value)"
        @toggle-mute="() => !preview && media.toggleMute()"
      />
    </div>

    <label v-if="showProgress" class="media-control-progress">
      <span class="sr-only">{{ t('media.seek') }}</span>
      <input
        type="range"
        min="0"
        :max="progressMax"
        step="1000"
        :value="progressValue"
        @click.stop
        @input="seek"
      />
    </label>
  </div>
</template>

<style scoped>
.media-control {
  display: grid;
  gap: 6px;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 10px;
  align-content: start;
}

.media-control--4x1 {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  padding: 8px 12px;
}

.media-control--4x2 {
  grid-template-columns: minmax(0, 1fr);
}

.media-control-info {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
}

.media-control-info:disabled {
  cursor: default;
}

.media-control-text {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.media-control-text strong {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.media-control-text small {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.media-control--2x2 .media-control-status,
.media-control--4x1 .media-control-status {
  display: none;
}

.media-control-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}

.media-control--4x2 .media-control-actions {
  justify-content: space-between;
}

.media-control-volume {
  min-width: 0;
}

.media-control-progress {
  display: block;
  width: 100%;
}

.media-control-progress input {
  width: 100%;
  height: 4px;
  accent-color: var(--meowv-os-accent);
  cursor: pointer;
}

.media-control--idle .media-control-actions {
  opacity: 0.55;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
