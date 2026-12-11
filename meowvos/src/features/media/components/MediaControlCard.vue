<script setup lang="ts">
import { computed } from 'vue';
import type { ControlSize } from '@/domain/controlCenter';
import { MEDIA_PHASE_LABELS, type MediaItem, type MediaSource } from '@/domain/media';
import { AppIcon } from '@/shared/icons';
import { useMediaStore } from '../store';
import { useMediaSource } from '../useMediaSource';
import MediaArtwork from './MediaArtwork.vue';
import MediaTransport from './MediaTransport.vue';
import MediaVolume from './MediaVolume.vue';
import MediaProgress from './MediaProgress.vue';
import type { Translate } from '@/i18n';
const props = defineProps<{
  source: MediaSource;
  size: ControlSize;
  t: Translate;
  preview?: boolean;
  openApp?: () => void;
}>();
const media = useMediaStore();
const source = useMediaSource(() => props.source);
const current = computed<MediaItem | null>(() =>
  props.preview
    ? {
        source: props.source,
        id: 'preview',
        title: props.t(`media.sample.${props.source}`),
        subtitle: props.t(`media.sample.${props.source}Subtitle`),
        live: props.source === 'radio',
      }
    : source.item.value,
);
const phase = computed(() => (props.preview ? 'paused' : source.phase.value));
const status = computed(() =>
  current.value ? props.t(MEDIA_PHASE_LABELS[phase.value]) : props.t('media.idle'),
);
const spec = computed(() =>
  props.size === '4x1'
    ? { art: 28, button: 24, primary: 28 }
    : props.size === '4x2'
      ? { art: 40, button: 28, primary: 32 }
      : { art: 32, button: 24, primary: 28 },
);
const showProgress = computed(
  () =>
    props.size === '4x2' &&
    props.source === 'music' &&
    !!current.value &&
    (props.preview || (source.durationMs.value ?? 0) > 0),
);
function open() {
  if (!props.preview) props.openApp?.();
}
function toggle() {
  if (props.preview) return;
  if (source.owns.value) void source.toggle();
  else open();
}
</script>
<template>
  <div
    class="media-control"
    :class="[`media-control--${size}`, { 'has-progress': showProgress }]"
    :inert="preview || undefined"
    :style="{
      '--transport-button-size': spec.button + 'px',
      '--transport-primary-size': `min(${spec.primary}px, calc(var(--control-cell, 52px) - 10px))`,
    }"
  >
    <button
      type="button"
      class="media-control-info"
      :aria-label="t('media.openApp')"
      @click.stop="open"
    >
      <MediaArtwork
        v-if="current?.artwork"
        :src="current.artwork"
        :icon="props.source"
        :size="size === '4x1' ? 'min(28px, calc(var(--control-cell, 52px) - 10px))' : spec.art"
        :fit="props.source === 'radio' ? 'contain' : 'cover'"
        eager
      />
      <AppIcon
        v-else
        :name="props.source"
        :size="size === '4x1' ? 'min(28px, calc(var(--control-cell, 52px) - 10px))' : spec.art"
      />
      <span class="media-control-text">
        <strong :title="current?.title">{{
          current?.title ?? t(props.source === 'radio' ? 'radio.choose' : 'music.choose')
        }}</strong>
        <small>{{ current?.subtitle ?? status }}</small>
        <small v-if="size === '4x2' && current" class="media-control-status">{{ status }}</small>
      </span>
    </button>
    <MediaProgress
      v-if="showProgress"
      class="media-control-progress"
      :item-id="props.source + ':' + current?.id"
      :position-ms="preview ? 65000 : source.positionMs.value"
      :duration-ms="preview ? 240000 : source.durationMs.value"
      :seekable="preview || source.seekable.value"
      :t="t"
      @seek="!preview && source.seek($event)"
    />
    <div class="media-control-actions">
      <MediaTransport
        :pending="preview ? null : source.navigationPending.value"
        :phase="phase"
        :can-previous="preview || source.canPrevious.value"
        :can-next="preview || source.canNext.value"
        :show-previous="!!current"
        :show-next="!!current"
        :primary-action="!current ? 'open' : undefined"
        size="compact"
        :t="t"
        @previous="!preview && source.previous()"
        @next="!preview && source.next()"
        @toggle="toggle"
      />
      <MediaVolume
        v-if="size === '4x2'"
        class="media-control-volume"
        :volume="preview ? 0.7 : media.volume"
        :muted="preview ? false : media.muted"
        :t="t"
        compact
        @update:volume="!preview && media.setVolume($event)"
        @toggle-mute="!preview && media.toggleMute()"
      />
    </div>
  </div>
</template>
<style scoped>
.media-control {
  box-sizing: border-box;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 4px;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  padding: 8px;
  overflow: hidden;
}
.media-control--4x1 {
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: minmax(0, 1fr);
  padding: 4px 8px;
  align-items: center;
}
.media-control--4x2.has-progress {
  grid-template-rows: minmax(0, 1fr) auto auto;
}
.media-control-info {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
}
.media-control-info > :first-child {
  flex: none;
}
.media-control-text {
  display: grid;
  min-width: 0;
  gap: 1px;
}
.media-control-text strong,
.media-control-text small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.2;
}
.media-control-text strong {
  font-size: 12px;
  font-weight: 600;
}
.media-control-text small {
  color: var(--text-muted);
  font-size: 10px;
}
.media-control-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
}
.media-control--4x2 .media-control-actions {
  justify-content: space-between;
}
.media-control-volume {
  flex: 0 1 94px;
}
.media-control-volume :deep(input) {
  width: 100%;
  min-width: 0;
}
.media-control-info:focus-visible {
  outline: 2px solid var(--meowv-os-focus);
  outline-offset: 2px;
  border-radius: 8px;
}
@container (max-width:210px) {
  .media-control--4x2 .media-control-status {
    display: none;
  }
}
</style>
