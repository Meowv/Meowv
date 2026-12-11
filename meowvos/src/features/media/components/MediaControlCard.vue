<script setup lang="ts">
import { computed } from 'vue';
import type { ControlSize } from '@/domain/controlCenter';
import { MEDIA_PHASE_LABELS, type MediaSource } from '@/domain/media';
import { AppIcon } from '@/shared/icons';
import { mediaErrorMessage } from '../format';
import { mediaPreview } from '../preview';
import MediaArtworkBackground from './MediaArtworkBackground.vue';
import MediaScrollingText from './MediaScrollingText.vue';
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
source.initialize(() => !props.preview);
const current = computed(() =>
  props.preview ? mediaPreview(props.source, props.t) : source.displayItem.value,
);
const phase = computed(() => (props.preview ? 'paused' : source.phase.value));
const loading = computed(() => !props.preview && source.loading.value);
const playDisabled = computed(() => loading.value && !current.value && !source.busy.value);
const status = computed(() => {
  const code = !props.preview && source.errorCode.value;
  if (code) return mediaErrorMessage(props.source, code, props.t);
  if (current.value && !source.busy.value)
    return current.value?.subtitle ?? props.t(MEDIA_PHASE_LABELS[phase.value]);
  return props.t(MEDIA_PHASE_LABELS[phase.value]);
});
const spec = computed(() =>
  props.size === '4x1'
    ? { art: 32, button: 26, primary: 32 }
    : props.size === '4x2'
      ? { art: 48, button: 30, primary: 34 }
      : { art: 38, button: 25, primary: 30 },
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
  if (props.preview || playDisabled.value) return;
  if (source.initialLoadFailed.value) void source.retryInitialization();
  else void source.toggleSource();
}
</script>
<template>
  <div
    class="media-control media-themed"
    :class="[`media-control--${size}`, { 'has-progress': showProgress }]"
    :inert="preview || undefined"
    :aria-busy="loading || undefined"
    :style="{
      '--transport-button-size': spec.button + 'px',
      '--transport-primary-size': `min(${spec.primary}px, calc(var(--control-cell, 52px) - 10px))`,
    }"
  >
    <MediaArtworkBackground :src="current?.artwork" :live="props.source === 'radio'" />
    <button
      type="button"
      class="media-control-info"
      :aria-label="t('media.openApp')"
      data-no-drag
      @pointerdown.stop
      @click.stop="open"
    >
      <MediaArtwork
        v-if="current?.artwork"
        :src="current.artwork"
        :icon="props.source"
        :size="size === '4x1' ? 'min(32px, calc(var(--control-cell, 52px) - 10px))' : spec.art"
        :fit="props.source === 'radio' ? 'contain' : 'cover'"
        eager
        smooth
      />
      <AppIcon
        v-else
        :name="props.source"
        :size="size === '4x1' ? 'min(32px, calc(var(--control-cell, 52px) - 10px))' : spec.art"
      />
      <span class="media-control-text">
        <MediaScrollingText
          class="media-control-title"
          :text="current?.title ?? t(loading ? 'media.loadingResource' : 'media.sourceUnavailable')"
          :animated="false"
        />
        <small>{{ status }}</small>
      </span>
    </button>
    <MediaProgress
      v-if="showProgress"
      class="media-control-progress"
      :item-id="props.source + ':' + current?.id"
      :position-ms="preview ? 65000 : source.positionMs.value"
      :duration-ms="preview ? 240000 : source.durationMs.value"
      :seekable="!preview && source.seekable.value"
      :t="t"
      @seek="!preview && source.seek($event)"
    />
    <div class="media-control-actions">
      <MediaTransport
        :pending="preview ? null : source.navigationPending.value"
        :phase="phase"
        :primary-disabled="playDisabled"
        :source="props.source"
        :can-previous="preview || source.canPrevious.value"
        :can-next="preview || source.canNext.value"
        :show-previous="!!current"
        :show-next="!!current"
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
.media-control-title,
.media-control-text small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.2;
}
.media-control-title {
  font-size: 12px;
  font-weight: 600;
}
.media-control-text small {
  color: var(--media-secondary);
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
  background: var(--meowv-os-hover);
  border-radius: 8px;
}
@container (max-width:210px) {
  .media-control-volume {
    flex-basis: 72px;
  }
}
</style>
