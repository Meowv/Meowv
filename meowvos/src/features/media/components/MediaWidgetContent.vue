<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from 'vue';
import type { WidgetSize } from '@/domain/desktop';
import { MEDIA_PHASE_LABELS, type MediaSource } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { ArtworkTheme } from '../artworkTheme';
import { useMediaSource } from '../useMediaSource';
import { mediaErrorMessage } from '../format';
import { useMediaVisualActivity } from '../visualActivity';
import MediaArtwork from './MediaArtwork.vue';
import MediaArtworkBackground from './MediaArtworkBackground.vue';
import MediaProgress from './MediaProgress.vue';
import MediaTransport from './MediaTransport.vue';
import MediaVinylDisc from './MediaVinylDisc.vue';
import MediaWave from './MediaWave.vue';

const props = defineProps<{
  source: MediaSource;
  size: WidgetSize;
  daily?: {
    track?: { title: string; subtitle: string; artwork?: string } | null;
    active?: boolean;
    loading?: boolean;
    error?: string;
  };
  preview?: boolean;
  interactiveProgress?: boolean;
  t: Translate;
}>();

const emit = defineEmits<{ 'open-app': []; 'daily-toggle': [] }>();
const playback = useMediaSource(() => props.source);
playback.initialize(() => !props.preview && !props.daily);
const root = useTemplateRef<HTMLElement>('root');
const { onScreen, documentVisible } = useMediaVisualActivity(root);
const player = computed(() => (props.preview ? null : playback.displayItem.value));
const current = computed(() => (props.daily && !props.preview ? props.daily.track : player.value));
const phase = computed(() =>
  props.preview
    ? 'paused'
    : props.daily && !props.daily.active
      ? props.daily.track || props.daily.loading
        ? 'idle'
        : 'error'
      : playback.phase.value,
);
const loading = computed(
  () => !props.preview && (props.daily ? props.daily.loading : playback.loading.value),
);
const playDisabled = computed(
  () => !!loading.value && !current.value && (!!props.daily || !playback.busy.value),
);
const vinyl = computed(() => props.source === 'music' && props.size === 'large');
const wave = computed(() => props.source === 'radio');
const theme = shallowRef<ArtworkTheme | null>(null);
const visible = computed(() => onScreen.value && documentVisible.value);
const playing = computed(() => phase.value === 'playing');
const animated = computed(() => playing.value && visible.value);
const subtitle = computed(() => {
  if (props.preview) return '';
  if (props.daily) {
    if (!current.value)
      return loading.value
        ? props.t('music.loading')
        : props.daily.error
          ? mediaErrorMessage('music', props.daily.error, props.t)
          : props.t('music.playbackEmpty');
    if (!props.daily.active || !playback.errorCode.value)
      return [current.value.title, current.value.subtitle].filter(Boolean).join(' · ');
  }
  if (playback.errorCode.value)
    return mediaErrorMessage(props.source, playback.errorCode.value, props.t);
  if (playback.navigationError.value) return props.t('media.' + playback.navigationError.value);
  if (playback.busy.value) return props.t(MEDIA_PHASE_LABELS[phase.value]);
  return (
    current.value?.subtitle ??
    (!current.value ? props.t(wave.value ? 'radio.pickHint' : 'widget.music.idleHint') : '')
  );
});
const title = computed(() =>
  props.daily
    ? props.t('music.daily')
    : (current.value?.title ??
      props.t(loading.value ? 'media.loadingResource' : 'widget.' + props.source)),
);

function open() {
  if (!props.preview) emit('open-app');
}
function openFromSurface(event: MouseEvent) {
  if (props.preview || props.source !== 'music') return;
  const target = event.target;
  if (target instanceof Element && target.closest('button, input, [data-no-open-app]')) return;
  event.stopPropagation();
  open();
}
function toggle() {
  if (props.preview || playDisabled.value) return;
  if (props.daily) emit('daily-toggle');
  else if (playback.initialLoadFailed.value) void playback.retryInitialization();
  else void playback.toggleSource();
}
</script>

<template>
  <div
    ref="root"
    class="media-widget media-themed"
    :style="{ '--media-artwork-hue': theme?.primary }"
    :class="{ 'with-volume': interactiveProgress }"
    :data-media-phase="phase"
    :data-media-variant="vinyl ? 'vinyl' : daily ? 'daily' : wave ? 'waveform' : 'artwork'"
    :aria-busy="loading || undefined"
    :data-media-hidden="!visible ? '' : undefined"
    :inert="preview || undefined"
    @click="openFromSurface"
  >
    <MediaArtworkBackground
      :src="current?.artwork"
      :live="source === 'radio'"
      :visible="visible"
      widget
      @theme="theme = $event"
    />
    <div class="media-widget-layout">
      <div class="media-widget-visual">
        <button
          type="button"
          class="media-widget-art"
          :aria-label="t('media.openApp')"
          @click.stop="open"
        >
          <MediaVinylDisc v-if="vinyl" :src="current?.artwork" :active="animated" />
          <MediaArtwork
            v-else
            :src="current?.artwork"
            :icon="source"
            :fit="source === 'radio' ? 'contain' : 'cover'"
            size="var(--media-visual-side)"
            eager
            smooth
          />
        </button>
      </div>
      <button type="button" class="media-widget-text" @click.stop="open">
        <strong :title="title">{{ title }}</strong>
        <span v-if="subtitle" :title="subtitle">{{ subtitle }}</span>
      </button>
      <MediaWave v-if="wave" class="media-widget-wave" :active="animated" />
      <MediaProgress
        v-else-if="
          (!vinyl || interactiveProgress) &&
          !daily &&
          player &&
          (playback.durationMs.value ?? 0) > 0
        "
        class="media-widget-progress"
        data-no-open-app
        :item-id="player.id"
        :position-ms="playback.positionMs.value"
        :duration-ms="playback.durationMs.value"
        :seekable="!!interactiveProgress && playback.seekable.value"
        :read-only="!interactiveProgress"
        @seek="interactiveProgress && playback.seek($event)"
        :t="t"
      />
      <slot name="volume" />
      <MediaTransport
        class="media-widget-transport"
        :pending="preview || daily ? null : playback.navigationPending.value"
        :phase="phase"
        :primary-disabled="playDisabled"
        :source="source"
        :show-previous="!daily"
        :show-next="!daily"
        :can-previous="preview || playback.canPrevious.value"
        :can-next="preview || playback.canNext.value"
        :t="t"
        @toggle="toggle"
        @previous="!preview && playback.previous()"
        @next="!preview && playback.next()"
      />
    </div>
  </div>
</template>
<style scoped>
.media-widget {
  container: media-widget / size;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
  --media-accent: light-dark(
    color-mix(in srgb, var(--media-artwork-hue, #555c66) 24%, #12171d),
    color-mix(in srgb, var(--media-artwork-hue, #9ba1a9) 18%, white)
  );
  --media-progress-fill: var(--media-accent);
}
.media-widget-layout {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  display: grid;
  align-items: center;
  grid-template:
    'visual text' minmax(0, 1fr)
    'signal signal' 13% 'controls controls' 27% / 46% minmax(0, 1fr);
  gap: 3cqh 5cqw;
  padding: 9cqh 8cqw 7cqh;
  --transport-button-size: clamp(26px, 21cqh, 40px);
  --transport-primary-size: clamp(30px, 24cqh, 48px);
  --transport-icon: clamp(17px, 12cqh, 25px);
  --transport-play-icon: clamp(22px, 16cqh, 34px);
}
[data-media-variant='waveform'] .media-widget-layout {
  grid-template-columns: 42% minmax(0, 1fr);
}
.media-widget-visual {
  grid-area: visual;
  container: media-visual / size;
  display: grid;
  place-items: center;
  align-self: stretch;
  min-width: 0;
  min-height: 0;
}
.media-widget-art,
.media-widget-text {
  display: grid;
  min-width: 0;
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  cursor: pointer;
  text-align: start;
}
.media-widget-art {
  --media-visual-side: min(100cqw, 100cqh);
  --artwork-radius: calc(var(--media-visual-side) * 0.16);
  --artwork-background: var(--media-button);
  border-radius: var(--artwork-radius);
}
.media-widget-text {
  grid-area: text;
  gap: 3cqh;
  line-height: 1.25;
  border-radius: 4px;
}
.media-widget-text strong,
.media-widget-text span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.media-widget-text strong {
  font-size: clamp(13px, calc(8.7cqh + var(--ui-text-step)), 21px);
  font-weight: var(--font-weight-medium);
}
@container media-widget (min-height:140px) {
  [data-media-variant='artwork'] .media-widget-text strong,
  [data-media-variant='waveform'] .media-widget-text strong {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
    white-space: normal;
  }
}
.media-widget-text span {
  color: var(--media-secondary);
  font-size: clamp(11px, calc(6.9cqh + var(--ui-text-step)), 16px);
  font-weight: var(--font-weight-regular);
}
.media-widget-text:focus-visible {
  background: var(--meowv-os-focus);
}
.media-widget-art:focus-visible {
  scale: 0.92;
}
.media-widget-progress,
.media-widget-wave {
  grid-area: signal;
}
.media-widget-wave {
  height: clamp(12px, 8cqh, 18px);
}
.media-widget-transport {
  grid-area: controls;
  justify-content: space-between;
  color: var(--media-accent);
}
[data-media-variant='vinyl'] .media-widget-layout {
  grid-template: 'visual text' minmax(0, 1fr) 'visual controls' minmax(0, 1fr) / 44% minmax(0, 1fr);
  gap: 6cqh 6cqw;
  padding: 10cqh 9cqw 10cqh 6cqw;
}
[data-media-variant='vinyl'] .media-widget-text {
  align-self: end;
  gap: 4cqh;
}
[data-media-variant='vinyl'] strong {
  font-size: clamp(14px, calc(10cqh + var(--ui-text-step)), 24px);
}
[data-media-variant='vinyl'] span {
  font-size: clamp(12px, calc(7.5cqh + var(--ui-text-step)), 18px);
}
[data-media-variant='vinyl'] .media-widget-transport {
  align-self: start;
  max-width: 200px;
}
[data-media-variant='daily'] .media-widget-layout {
  grid-template: 'text text' auto 'visual controls' minmax(0, 1fr) / 61% minmax(0, 1fr);
  gap: 6cqh 4cqw;
  padding: 9cqh 9cqw;
  --transport-primary-background: var(--media-accent);
  --transport-primary-color: light-dark(white, #161a20);
  --transport-primary-focus: color-mix(
    in srgb,
    var(--media-accent) 74%,
    var(--transport-primary-color)
  );
  --transport-primary-hover: color-mix(
    in srgb,
    var(--media-accent) 88%,
    var(--transport-primary-color)
  );
  --transport-primary-size: clamp(30px, 21cqh, 46px);
  --transport-play-icon: clamp(17px, 12cqh, 26px);
}
[data-media-variant='daily'] .media-widget-text {
  gap: 2cqh;
}
[data-media-variant='daily'] .media-widget-transport {
  place-self: end;
}
[data-media-variant='daily'] .media-widget-visual {
  justify-items: start;
}

.with-volume .media-widget-layout {
  grid-template:
    'visual text text' minmax(0, 1fr)
    'visual signal signal' 18px 'visual controls volume' 32px / 29% minmax(86px, 1fr) minmax(
      0,
      0.85fr
    );
  padding: 8px 12px;
  gap: 3px 8px;
  --transport-button-size: 25px;
  --transport-primary-size: 28px;
  --transport-icon: 16px;
  --transport-play-icon: 22px;
}
.with-volume .media-widget-text {
  align-self: center;
  gap: 2px;
}
.with-volume .media-widget-transport {
  gap: 2px;
  align-self: center;
}
.with-volume .media-widget-text strong {
  font-size: var(--text-body-size);
}
.with-volume .media-widget-text span {
  font-size: var(--text-caption-size);
}
.with-volume .media-widget-progress :deep(> span) {
  display: none;
}
@container media-widget (max-width:245px) {
  .with-volume .media-widget-layout {
    grid-template-columns: 24% minmax(80px, 1fr) minmax(0, 0.78fr);
    padding: 6px 8px;
    gap: 2px 4px;
  }
}
@container media-widget (max-width:145px) {
  .media-widget-layout {
    padding: 8px;
    gap: 3px 7px;
  }
  .media-widget-text {
    gap: 3px;
  }
}
</style>
