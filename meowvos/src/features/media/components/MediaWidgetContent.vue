<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import type { WidgetSize } from '@/domain/desktop';
import { MEDIA_PHASE_LABELS, type MediaSource } from '@/domain/media';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { useMediaSource } from '../useMediaSource';
import { useMediaVisualActivity } from '../visualActivity';
import { mediaErrorMessage } from '../format';
import { mediaPreview } from '../preview';
import MediaArtwork from './MediaArtwork.vue';
import MediaArtworkBackground from './MediaArtworkBackground.vue';
import MediaProgress from './MediaProgress.vue';
import MediaScrollingText from './MediaScrollingText.vue';
import MediaTransport from './MediaTransport.vue';
import MediaVinylDisc from './MediaVinylDisc.vue';
import MediaWave from './MediaWave.vue';

const props = defineProps<{
  source: MediaSource;
  size: WidgetSize;
  variant?: 'artwork' | 'vinyl' | 'waveform';
  preview?: boolean;
  lyric?: string;
  t: Translate;
}>();
const emit = defineEmits<{ 'open-app': []; 'open-lyrics': [] }>();
const playback = useMediaSource(() => props.source);
const root = useTemplateRef<HTMLElement>('root');
const { onScreen, documentVisible } = useMediaVisualActivity(root);
const current = computed(() =>
  props.preview ? mediaPreview(props.source, props.t) : playback.item.value,
);
const phase = computed(() => (props.preview ? 'paused' : playback.phase.value));
const small = computed(() => props.size === 'small');
const wide = computed(() => props.size === 'large');
const vinyl = computed(() => props.source === 'music' && !small.value && props.variant === 'vinyl');
const wave = computed(
  () => props.source === 'radio' && !small.value && (wide.value || props.variant === 'waveform'),
);
const animated = computed(
  () => phase.value === 'playing' && documentVisible.value && onScreen.value,
);
const title = computed(() => {
  if (current.value) return current.value.title;
  if (!props.preview && playback.errorCode.value)
    return mediaErrorMessage(props.source, playback.errorCode.value, props.t);
  return props.t(`${props.source}.choose`);
});
const subtitle = computed(() => {
  const item = current.value;
  const code = playback.errorCode.value;
  if (!props.preview && code) return mediaErrorMessage(props.source, code, props.t);
  if (!props.preview && playback.navigationError.value)
    return props.t(`media.${playback.navigationError.value}`);
  if (!props.preview && playback.busy.value) return props.t(MEDIA_PHASE_LABELS[phase.value]);
  if (!item) return props.t('media.idle');
  const state =
    phase.value === 'paused' && !props.preview
      ? props.t('media.status.paused')
      : item.live
        ? props.t('media.live')
        : '';
  return [item.subtitle, state].filter(Boolean).join(' · ');
});
function open() {
  if (!props.preview) emit('open-app');
}
</script>

<template>
  <div
    ref="root"
    class="media-widget media-themed"
    :class="[`media-widget--${size}`, { 'has-vinyl': vinyl, 'has-wave': wave }]"
    :data-media-phase="phase"
    :data-media-variant="vinyl ? 'vinyl' : wave && variant === 'waveform' ? 'waveform' : 'artwork'"
    :inert="preview || undefined"
  >
    <MediaArtworkBackground :src="current?.artwork" :live="source === 'radio'" />
    <div class="media-widget-visual">
      <MediaVinylDisc
        v-if="vinyl"
        :src="current?.artwork"
        :active="animated"
        :phase="phase"
        :t="t"
        @toggle="!preview && playback.toggleSource()"
      />
      <button
        v-else
        type="button"
        class="media-widget-art"
        :aria-label="t('media.openApp')"
        data-no-drag
        @pointerdown.stop
        @click.stop="open"
      >
        <MediaArtwork
          :src="current?.artwork"
          :icon="source"
          :fit="source === 'radio' ? 'contain' : 'cover'"
          size="var(--media-widget-art-size)"
          eager
          smooth
        />
      </button>
      <MediaWave v-if="wave && !wide" class="media-widget-visual-wave" :active="animated" />
    </div>
    <button
      type="button"
      class="media-widget-text"
      data-no-drag
      @pointerdown.stop
      @click.stop="open"
    >
      <MediaScrollingText class="media-widget-title" :text="title" :animated="animated" />
      <MediaScrollingText
        v-if="subtitle"
        class="media-widget-subtitle"
        :text="subtitle"
        :animated="animated"
      />
    </button>
    <MediaProgress
      v-if="wide && source === 'music' && current"
      class="media-widget-extra media-widget-progress"
      :item-id="current.id"
      :position-ms="preview ? 65000 : playback.positionMs.value"
      :duration-ms="preview ? 240000 : playback.durationMs.value"
      :seekable="!preview && playback.seekable.value"
      :t="t"
      @seek="!preview && playback.seek($event)"
    />
    <MediaWave
      v-else-if="wave && wide"
      class="media-widget-extra media-widget-wide-wave"
      :active="animated"
    />
    <div class="media-widget-actions">
      <MediaTransport
        :pending="preview ? null : playback.navigationPending.value"
        :phase="phase"
        :show-primary="!vinyl"
        :can-previous="preview || playback.canPrevious.value"
        :can-next="preview || playback.canNext.value"
        :t="t"
        @toggle="!preview && playback.toggleSource()"
        @previous="!preview && playback.previous()"
        @next="!preview && playback.next()"
      />
      <button
        v-if="source === 'music' && (wide || vinyl)"
        type="button"
        class="media-widget-lyrics"
        :aria-label="t('music.lyrics')"
        data-no-drag
        @pointerdown.stop
        @click.stop="!preview && emit('open-lyrics')"
      >
        <UiIcon name="file-text" :size="17" />
      </button>
    </div>
    <p v-if="wide && lyric" class="media-widget-lyric" :title="lyric">{{ lyric }}</p>
  </div>
</template>

<style scoped>
.media-widget {
  container: media-widget / size;
  box-sizing: border-box;
  display: grid;
  grid-template: 'visual' minmax(0, 1fr) 'text' auto 'actions' auto / minmax(0, 1fr);
  width: 100%;
  height: 100%;
  padding: clamp(7px, 6%, 14px);
  gap: 4px;
  overflow: hidden;
  border-radius: inherit;
  --media-widget-art-size: clamp(26px, min(57cqw, calc(100cqh - 76px)), 108px);
  --media-vinyl-size: clamp(35px, min(65cqw, calc(100cqh - 67px)), 142px);
  --transport-button-size: clamp(24px, 19cqh, 36px);
  --transport-primary-size: clamp(28px, 24cqh, 44px);
}
.media-widget-visual {
  grid-area: visual;
  display: flex;
  align-items: center;
  min-height: 0;
  min-width: 0;
  gap: 8px;
}
.has-vinyl .media-widget-visual {
  justify-content: center;
}
.media-widget--medium.has-vinyl .media-widget-visual {
  padding-inline-end: 8%;
}
.media-widget-art,
.media-widget-text,
.media-widget-lyrics {
  min-width: 0;
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  cursor: pointer;
}
.media-widget-art {
  display: grid;
  place-items: center;
  border-radius: calc(var(--media-widget-art-size) * 0.22);
  box-shadow: 0 3px 12px rgb(15 11 31 / 19%);
}
.media-widget-art :deep(.media-artwork) {
  color: var(--media-secondary);
  background: var(--media-button);
}
.media-widget-text {
  grid-area: text;
  align-content: center;
  display: grid;
  text-align: start;
  border-radius: 4px;
}
.media-widget-title {
  font-size: clamp(11px, 8cqw, 16px);
  font-weight: 700;
  line-height: 1.22;
}
.media-widget-subtitle {
  margin-top: 2px;
  color: var(--media-secondary);
  font-size: clamp(9px, 5cqw, 12px);
  line-height: 1.26;
}
.media-widget-extra {
  grid-area: extra;
}
.media-widget-actions {
  grid-area: actions;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
}
.media-widget--medium:not(.has-vinyl) .media-widget-actions {
  justify-content: center;
}
.media-widget-lyrics {
  display: grid;
  place-items: center;
  flex: none;
  border-radius: 50%;
  width: var(--transport-primary-size);
  height: var(--transport-primary-size);
  color: var(--media-secondary);
}
.media-widget-lyrics:hover,
.media-widget-lyrics:focus-visible {
  background: var(--media-button-hover);
}
.media-widget-visual-wave {
  flex: 1;
  align-self: stretch;
  height: 64%;
  min-width: 0;
  margin-block: auto;
  padding: 4px;
  border-radius: 10px;
  background: var(--media-button);
}
.media-widget--medium.has-wave .media-widget-art {
  --media-widget-art-size: clamp(27px, min(39cqw, calc(100cqh - 75px)), 74px);
}
.media-widget-wide-wave {
  height: 22px;
  justify-content: flex-start;
}
.media-widget-lyric {
  grid-area: lyric;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--media-secondary);
  font-size: 11px;
}
.media-widget--small {
  grid-template: 'visual text' minmax(0, 1fr) 'visual actions' auto / auto minmax(0, 1fr);
  align-items: end;
  column-gap: clamp(5px, 4cqw, 10px);
  padding: clamp(5px, 4%, 10px);
  padding-block: 4px;
  row-gap: 2px;
  --media-widget-art-size: clamp(28px, min(79cqh, 32cqw), 64px);
  --transport-button-size: clamp(21px, 38cqh, 30px);
  --transport-primary-size: clamp(24px, 41cqh, 34px);
}
.media-widget--small .media-widget-visual {
  grid-row: 1 / -1;
  align-self: center;
}
.media-widget--small .media-widget-title {
  font-size: clamp(10px, 7cqw, 14px);
}
.media-widget--small .media-widget-subtitle {
  margin-top: 0;
}
.media-widget--small .media-widget-actions {
  align-self: center;
}
.media-widget--large {
  grid-template-areas:
    'visual text'
    'visual lyric'
    'visual extra'
    'visual actions';
  grid-template-rows: minmax(0, 1fr) auto auto auto;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: clamp(12px, 5cqw, 28px);
  padding: clamp(9px, 4%, 20px);
  --media-widget-art-size: clamp(48px, min(75cqh, 33cqw), 148px);
  --media-vinyl-size: clamp(44px, min(68cqh, 31cqw), 150px);
}
.media-widget--large.has-vinyl .media-widget-visual {
  margin-inline-end: 12px;
}
.media-widget--large .media-widget-text {
  align-self: end;
}
.media-widget--large .media-widget-title {
  font-size: clamp(13px, 5.4cqw, 24px);
}
.media-widget--large .media-widget-subtitle {
  font-size: clamp(10px, 3cqw, 14px);
}
.media-widget--large[data-media-variant='waveform'] .media-widget-wide-wave {
  height: clamp(19px, 19cqh, 35px);
  padding: 3px 8px;
  border-radius: 9px;
  background: var(--media-button);
}
@container media-widget (max-width: 146px) {
  .media-widget--small
    .media-widget-actions
    :deep(button:first-child:not(.media-transport-primary)) {
    display: none;
  }
}
@container media-widget (max-height: 60px) {
  .media-widget--small .media-widget-subtitle {
    display: none;
  }
  .media-widget--small .media-widget-actions {
    --transport-primary-size: 24px;
    --transport-button-size: 21px;
  }
}
@container media-widget (max-height: 41px) {
  .media-widget--small
    .media-widget-actions
    :deep(button:first-child:not(.media-transport-primary)) {
    display: none;
  }
  .media-widget--small .media-widget-actions {
    --transport-primary-size: 21px;
  }
  .media-widget--small .media-widget-title {
    font-size: 10px;
  }
}
@container media-widget (max-height: 118px) {
  .media-widget-lyric {
    display: none;
  }
}
</style>
