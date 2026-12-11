<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import type { WidgetSize } from '@/domain/desktop';
import { MEDIA_PHASE_LABELS, type MediaSource } from '@/domain/media';
import type { Translate } from '@/i18n';
import { useMediaSource } from '../useMediaSource';
import { mediaErrorMessage } from '../format';
import { mediaPreview } from '../preview';
import { useMediaVisualActivity } from '../visualActivity';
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
  variant?: string;
  preview?: boolean;
  lyric?: string;
  t: Translate;
}>();

const emit = defineEmits<{ 'open-app': [] }>();
const playback = useMediaSource(() => props.source);
playback.initialize(() => !props.preview);
const root = useTemplateRef<HTMLElement>('root');
const { onScreen, documentVisible } = useMediaVisualActivity(root);
const current = computed(() =>
  props.preview ? mediaPreview(props.source, props.t) : playback.displayItem.value,
);
const phase = computed(() => (props.preview ? 'paused' : playback.phase.value));
const loading = computed(() => !props.preview && playback.loading.value);
const playDisabled = computed(() => loading.value && !current.value && !playback.busy.value);
const wide = computed(() => props.size === 'large');
const vinyl = computed(
  () => props.source === 'music' && props.size !== 'small' && props.variant === 'vinyl',
);
const wave = computed(() => props.source === 'radio' && props.size !== 'small');
const playing = computed(() => phase.value === 'playing');
const animated = computed(() => playing.value && documentVisible.value && onScreen.value);
const idleMusic = computed(
  () => !props.preview && props.source === 'music' && !current.value && phase.value === 'idle',
);
const error = computed(() => {
  if (props.preview) return '';
  const code = playback.errorCode.value;
  if (code) return mediaErrorMessage(props.source, code, props.t);
  const navigation = playback.navigationError.value;
  return navigation ? props.t(`media.${navigation}`) : '';
});
const subtitle = computed(() => {
  if (current.value && error.value) return error.value;
  if (current.value) return current.value.subtitle;
  if (playback.busy.value) return props.t(MEDIA_PHASE_LABELS[phase.value]);
  if (idleMusic.value) return props.t('widget.music.idleHint');
  return undefined;
});
const lyricText = computed(() => {
  if (props.source !== 'music' || error.value) return '';
  return props.lyric || props.t('widget.music.instrumental');
});

function open() {
  if (!props.preview) emit('open-app');
}
function openFromSurface(event: MouseEvent) {
  if (props.preview || props.source !== 'music') return;
  const target = event.target;
  if (target instanceof Element && target.closest('button, input, [data-no-open-app]')) return;
  event.stopPropagation();
  emit('open-app');
}
function toggle() {
  if (props.preview || playDisabled.value) return;
  if (playback.initialLoadFailed.value) void playback.retryInitialization();
  else void playback.toggleSource();
}
</script>

<template>
  <div
    ref="root"
    class="media-widget media-themed"
    :class="[`media-widget--${size}`, `media-widget--${source}`, { 'has-wave': wave }]"
    :data-media-phase="phase"
    :data-media-variant="vinyl ? 'vinyl' : wave ? 'waveform' : 'artwork'"
    :aria-busy="loading || undefined"
    :data-media-hidden="!onScreen || !documentVisible ? '' : undefined"
    :data-moonlit="source === 'music' ? '' : undefined"
    :inert="preview || undefined"
    @click="openFromSurface"
  >
    <MediaArtworkBackground :src="current?.artwork" :live="source === 'radio'" />
    <div class="media-widget-layout">
      <div class="media-widget-visual">
        <MediaVinylDisc
          v-if="vinyl"
          :src="current?.artwork"
          :active="animated"
          :phase="phase"
          :primary-disabled="playDisabled"
          :t="t"
          @toggle="toggle"
        />
        <button
          v-else
          type="button"
          class="media-widget-art"
          :aria-label="t('media.openApp')"
          @click.stop="open"
        >
          <MediaArtwork
            :src="current?.artwork"
            :icon="source"
            fit="contain"
            size="var(--media-visual-side)"
            eager
            smooth
          />
        </button>
      </div>
      <div class="media-widget-content">
        <button type="button" class="media-widget-text" @click.stop="open">
          <template v-if="loading && !current">
            <span class="media-widget-skeleton" aria-hidden="true"></span>
            <span class="media-widget-skeleton" aria-hidden="true"></span>
            <span class="sr-only">{{ t('media.loadingResource') }}</span>
          </template>
          <template v-else>
            <MediaScrollingText
              class="media-widget-title"
              :text="current?.title ?? (error || t('media.sourceUnavailable'))"
              :animated="animated"
            />
            <span v-if="subtitle || (source === 'radio' && playing)" class="media-widget-subtitle">
              <span v-if="subtitle" class="media-widget-subtitle-text" :title="subtitle">{{
                subtitle
              }}</span>
              <span v-if="source === 'radio' && playing && !error" class="media-widget-live">{{
                t('media.live')
              }}</span>
            </span>
          </template>
        </button>
        <p
          v-if="wide && source === 'music' && lyricText"
          class="media-widget-lyric"
          :title="lyricText"
        >
          {{ lyricText }}
        </p>
        <MediaProgress
          v-if="wide && source === 'music' && current"
          class="media-widget-progress"
          data-no-open-app
          :item-id="current.id"
          :position-ms="preview ? 65000 : playback.positionMs.value"
          :duration-ms="preview ? 240000 : playback.durationMs.value"
          :seekable="false"
          :t="t"
        />
        <MediaWave v-if="wave" class="media-widget-wave" :active="animated" />
        <div class="media-widget-actions">
          <MediaTransport
            class="media-widget-transport"
            :pending="preview ? null : playback.navigationPending.value"
            :phase="phase"
            :primary-disabled="playDisabled"
            :source="source"
            :can-previous="preview || playback.canPrevious.value"
            :can-next="preview || playback.canNext.value"
            :t="t"
            @toggle="toggle"
            @previous="!preview && playback.previous()"
            @next="!preview && playback.next()"
          />
        </div>
      </div>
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
}
.media-widget-layout {
  box-sizing: border-box;
  display: grid;
  grid-template: 'visual' minmax(0, 1fr) 'text' auto 'actions' auto / minmax(0, 1fr);
  gap: clamp(2px, 2cqh, 5px);
  width: 100%;
  height: 100%;
  padding: clamp(5px, 5cqh, 14px);
  --transport-button-size: clamp(22px, 20cqh, 42px);
  --transport-primary-size: clamp(24px, 23cqh, 44px);
}
.media-widget-visual {
  grid-area: visual;
  container: media-visual / size;
  display: grid;
  place-items: center;
  min-width: 0;
  min-height: 0;
}
.media-widget-visual > * {
  --media-visual-side: min(100cqw, 100cqh);
}
.media-widget-art,
.media-widget-text {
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
  border-radius: calc(var(--media-visual-side) * 0.22);
  box-shadow: 0 4px 13px rgb(15 11 31 / 20%);
}
.media-widget-art :deep(.media-artwork) {
  color: var(--media-secondary);
  background: var(--media-button);
}
.media-widget--radio .media-widget-art {
  box-shadow: none;
}
.media-widget--radio :deep(.media-artwork:has(img)) {
  background: transparent;
}
.media-widget--radio :deep(.media-artwork img) {
  box-sizing: border-box;
  padding: 3%;
}
.media-widget-content {
  display: contents;
}
.media-widget-text {
  grid-area: text;
  display: grid;
  gap: 1px;
  align-content: center;
  justify-items: center;
  text-align: center;
  border-radius: 4px;
}
.media-widget-title {
  width: 100%;
  font-size: clamp(11px, 9cqh, 19px);
  font-weight: 700;
  line-height: 1.22;
}
.media-widget-subtitle {
  display: flex;
  justify-content: center;
  gap: 0.55em;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  color: var(--media-secondary);
  font-size: clamp(9px, 6cqh, 13px);
  line-height: 1.25;
}
.media-widget-subtitle-text,
.media-widget-lyric {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.media-widget-live {
  flex: none;
}
.media-widget-live::before {
  content: '';
  display: inline-block;
  width: 0.42em;
  height: 0.42em;
  margin-inline-end: 0.35em;
  border-radius: 50%;
  vertical-align: 0.1em;
  background: var(--media-progress-fill);
}
.media-widget-skeleton {
  width: 70%;
  height: 0.8em;
  margin-block: 2px;
  border-radius: 4px;
  background: var(--media-button);
  font-size: clamp(10px, 8cqh, 15px);
}
.media-widget-skeleton + .media-widget-skeleton {
  width: 45%;
  font-size: clamp(8px, 5cqh, 11px);
}
.media-widget-actions {
  grid-area: actions;
  display: grid;
  justify-items: center;
  min-width: 0;
}
.media-widget-transport {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  gap: 0;
  width: min(88%, 192px);
}
.media-widget-transport :deep(button) {
  max-width: 100%;
  outline-offset: -2px;
}
.media-widget-transport :deep(svg) {
  max-width: 82%;
  max-height: 82%;
}
.media-widget--small .media-widget-layout,
.media-widget--large .media-widget-layout {
  grid-template: 'visual content' minmax(0, 1fr) / min(39%, 100cqh) minmax(0, 1fr);
  column-gap: clamp(4px, 4cqw, 20px);
}
.media-widget--small .media-widget-layout {
  padding: clamp(2px, 6cqh, 9px) clamp(4px, 3cqw, 12px);
  --transport-button-size: clamp(12px, calc(65cqh - 16px), 38px);
  --transport-primary-size: clamp(14px, calc(65cqh - 15px), 44px);
}
.media-widget--small .media-widget-content,
.media-widget--large .media-widget-content {
  grid-area: content;
  display: grid;
  gap: clamp(1px, 2cqh, 8px);
  align-content: center;
  min-width: 0;
  min-height: 0;
}
.media-widget--small .media-widget-content {
  gap: 1px;
}
.media-widget--small .media-widget-text,
.media-widget--large .media-widget-text {
  grid-area: auto;
}
.media-widget--small .media-widget-text,
.media-widget--large .media-widget-text,
.has-wave.media-widget--medium .media-widget-text {
  justify-items: start;
  text-align: start;
}
.media-widget--small .media-widget-title {
  font-size: clamp(9px, 18cqh, 16px);
}
.media-widget--small .media-widget-subtitle {
  font-size: clamp(8px, 13cqh, 12px);
}
.media-widget--small .media-widget-actions,
.media-widget--large .media-widget-actions {
  grid-area: auto;
}
.media-widget--small .media-widget-transport {
  width: 100%;
  justify-items: stretch;
}
.media-widget--small :deep(.media-widget-transport button) {
  width: 100%;
}
.media-widget--small :deep(.media-widget-transport svg) {
  width: clamp(10px, 27cqh, 18px);
}
.media-widget--large .media-widget-layout {
  grid-template-columns: min(40%, 100cqh) minmax(0, 1fr);
  padding: clamp(6px, 6cqh, 18px);
}
.media-widget--large .media-widget-title {
  font-size: clamp(13px, 11cqh, 25px);
}
.media-widget--large .media-widget-transport {
  width: min(100%, 210px);
}
.media-widget-lyric {
  margin: 0;
  color: var(--media-secondary);
  font-size: clamp(9px, 6.5cqh, 14px);
  line-height: 1.2;
}
.media-lyric-enter-active {
  transition: opacity 220ms ease;
}
.media-lyric-enter-from {
  opacity: 0.4;
}
.has-wave.media-widget--medium .media-widget-layout {
  grid-template:
    'visual text' minmax(0, 1fr)
    'wave wave' minmax(10px, 0.65fr)
    'actions actions' auto / minmax(0, 39%) minmax(0, 1fr);
  column-gap: clamp(4px, 5cqw, 13px);
}
.media-widget-wave {
  grid-area: wave;
  min-height: 0;
}
.media-widget--large .media-widget-wave {
  grid-area: auto;
  height: clamp(15px, 25cqh, 50px);
}
@container media-widget (max-height: 51px) {
  .media-widget--small .media-widget-layout {
    grid-template-columns: min(34%, 100cqh) minmax(0, 1fr);
  }
  .media-widget--small .media-widget-text {
    gap: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .media-lyric-enter-active {
    transition: none;
  }
}

/* 留声月匣：让音乐小组件像桌面上的小型唱片雕塑，而不是播放器缩略图。 */
.media-widget[data-moonlit] {
  --moon-panel-top: light-dark(#f6f4ff, #15182f);
  --moon-panel-bottom: light-dark(#ebe8f8, #0b0d1e);
  --moon-void: light-dark(#e5e1f4, #090b17);
  --moon-edge-light: light-dark(rgb(255 255 255 / 72%), rgb(255 255 255 / 10%));
  --moon-edge-dark: light-dark(rgb(27 24 48 / 14%), rgb(0 0 0 / 30%));
  --moon-control: light-dark(rgb(27 24 48 / 8%), rgb(255 255 255 / 10%));
  --moon-control-edge: light-dark(rgb(27 24 48 / 16%), rgb(255 255 255 / 12%));
  --moon-accent: light-dark(#8a6a2f, #e8d6a8);
  --moon-accent-ink: light-dark(#fff, #15182f);
  --media-ink: light-dark(#1b1830, #f5f2ff);
  --media-secondary: light-dark(#57536f, #bfbcd8);
  --media-caption: light-dark(#6e6a88, #a3a0be);
  --media-button: var(--moon-control);
  --media-button-hover: light-dark(rgb(27 24 48 / 16%), rgb(255 255 255 / 18%));
  --media-progress-track: light-dark(rgb(27 24 48 / 18%), rgb(255 255 255 / 12%));
  --media-progress-fill: var(--moon-accent);
  --moon-glow: 0.45;
  border-radius: inherit;
  box-shadow:
    inset 1px 1px 0 var(--moon-edge-light),
    inset -1px -1px 0 var(--moon-edge-dark),
    0 4px 12px rgb(8 10 24 / 18%);
}
.media-widget[data-moonlit]::after {
  content: '';
  position: absolute;
  z-index: 2;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  box-shadow:
    inset 1px 1px 0 var(--moon-edge-light),
    inset -1px -1px 0 var(--moon-edge-dark);
}
.media-widget[data-moonlit][data-media-phase='playing'] {
  --moon-glow: 0.9;
}
.media-widget[data-moonlit] :deep(.media-artwork-background) {
  background: linear-gradient(145deg, var(--moon-panel-top), var(--moon-panel-bottom));
}
.media-widget[data-moonlit] :deep(.media-artwork-layer) {
  background:
    radial-gradient(
      ellipse at 6% 0%,
      color-mix(in oklab, var(--artwork-primary) 24%, transparent),
      transparent 72%
    ),
    linear-gradient(142deg, var(--moon-panel-top), var(--moon-panel-bottom));
}
.media-widget[data-moonlit] :deep(.media-artwork-layer img) {
  opacity: 0.14;
  filter: blur(20px);
}
.media-widget[data-moonlit] :deep(.media-artwork-background)::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: radial-gradient(rgb(255 255 255 / 3%) 0.5px, transparent 0.5px);
  background-size: 5px 5px;
}
.media-widget[data-moonlit] .media-widget-art {
  position: relative;
  box-sizing: border-box;
  width: var(--media-visual-side);
  height: var(--media-visual-side);
  padding: clamp(3px, 2.5cqh, 5px);
  border-radius: calc(var(--media-visual-side) * 0.18);
  background: var(--moon-void);
  box-shadow:
    inset 0 0 0 1px var(--moon-edge-dark),
    0 4px 12px rgb(8 10 24 / 22%);
}
.media-widget[data-moonlit] .media-widget-art::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(180deg, rgb(255 255 255 / 14%), transparent 32%);
  opacity: var(--moon-glow);
}
.media-widget[data-moonlit] .media-widget-art :deep(.media-artwork) {
  width: 100%;
  height: 100%;
  border-radius: calc(var(--media-visual-side) * 0.14);
  background: var(--moon-void);
}
.media-widget[data-moonlit] .media-widget-title {
  font-weight: 600;
  letter-spacing: 0.01em;
}
.media-widget[data-moonlit] .media-widget-subtitle {
  color: var(--media-secondary);
  letter-spacing: 0.03em;
}
.media-widget[data-moonlit] .media-widget-lyric {
  min-height: 1.2em;
  color: var(--media-caption);
  font-size: clamp(11px, 6.2cqh, 13px);
  line-height: 1.2;
  transition: none;
}
.media-widget[data-moonlit][data-media-phase='paused'] .media-widget-lyric {
  opacity: 0.72;
}
.media-widget[data-moonlit] :deep(.media-transport) {
  gap: 8px;
}
.media-widget[data-moonlit] :deep(.media-transport-button) {
  position: relative;
  width: var(--transport-button-size);
  height: var(--transport-button-size);
  border: 1px solid var(--moon-control-edge);
  background: var(--moon-control);
  color: var(--media-ink);
}
.media-widget[data-moonlit] :deep(.media-transport-button)::after {
  content: '';
  position: absolute;
  inset: -3px;
  border-radius: inherit;
}
.media-widget[data-moonlit] :deep(.media-transport-primary) {
  width: var(--transport-button-size);
  height: var(--transport-button-size);
  border-color: transparent;
  background: var(--moon-accent);
  color: var(--moon-accent-ink);
}
.media-widget[data-moonlit] :deep(.media-transport-button:active:not(:disabled)) {
  background: color-mix(in srgb, var(--moon-accent) 24%, var(--moon-control));
}
.media-widget[data-moonlit] :deep(.media-vinyl-control .media-transport-primary) {
  border-color: rgb(255 255 255 / 12%);
  background: rgb(11 13 30 / 72%);
  color: #fff;
}
.media-widget[data-moonlit] :deep(.media-progress) {
  gap: 6px;
  color: var(--media-caption);
  font-size: 11px;
}
.media-widget[data-moonlit] :deep(.media-progress input) {
  height: 16px;
  opacity: 1;
  cursor: default;
}
.media-widget[data-moonlit] :deep(.media-progress input::-webkit-slider-runnable-track) {
  height: 3px;
}
.media-widget[data-moonlit] :deep(.media-progress input::-webkit-slider-thumb) {
  width: 9px;
  height: 9px;
  margin-top: -3px;
  border: 0;
  background: var(--moon-accent);
  box-shadow: 0 0 0 2px rgb(8 10 24 / 22%);
}
.media-widget[data-moonlit] :deep(.media-progress input::-moz-range-track),
.media-widget[data-moonlit] :deep(.media-progress input::-moz-range-progress) {
  height: 3px;
}
.media-widget[data-moonlit] :deep(.media-progress input::-moz-range-thumb) {
  width: 9px;
  height: 9px;
  background: var(--moon-accent);
}
.media-widget[data-moonlit][data-media-phase='paused']
  :deep(.media-progress input::-webkit-slider-thumb) {
  border: 2px solid var(--moon-accent);
  background: transparent;
}
.media-widget[data-moonlit][data-media-phase='paused']
  :deep(.media-progress input::-moz-range-thumb) {
  border: 2px solid var(--moon-accent);
  background: transparent;
}
.media-widget[data-moonlit].media-widget--small .media-widget-layout {
  grid-template-columns: min(44%, 100cqh) minmax(0, 1fr);
  column-gap: clamp(6px, 4cqw, 14px);
  padding: clamp(4px, 5cqh, 9px) clamp(8px, 4cqw, 14px);
}
.media-widget[data-moonlit].media-widget--small .media-widget-content {
  grid-template-rows: minmax(0, 1fr) auto;
  align-content: stretch;
  gap: 0;
}
.media-widget[data-moonlit].media-widget--small .media-widget-title {
  font-size: clamp(12px, 15cqh, 14px);
}
.media-widget[data-moonlit].media-widget--small .media-widget-subtitle {
  font-size: clamp(10px, 12cqh, 11px);
}
.media-widget[data-moonlit].media-widget--small .media-widget-actions {
  align-self: end;
  justify-self: end;
}
.media-widget[data-moonlit].media-widget--small .media-widget-transport {
  width: auto;
  justify-items: end;
}
.media-widget[data-moonlit].media-widget--small :deep(.media-widget-transport button) {
  width: var(--transport-button-size);
}
.media-widget[data-moonlit].media-widget--small :deep(.media-widget-transport svg) {
  width: clamp(11px, 26cqh, 16px);
}
.media-widget[data-moonlit].media-widget--medium .media-widget-layout {
  grid-template-rows: minmax(0, 1.15fr) auto auto;
  gap: clamp(6px, 4cqh, 10px);
  padding: clamp(12px, 7cqh, 16px);
}
.media-widget[data-moonlit].media-widget--medium .media-widget-text {
  gap: 4px;
  align-content: center;
}
.media-widget[data-moonlit].media-widget--medium .media-widget-title {
  font-size: clamp(15px, 9cqh, 17px);
}
.media-widget[data-moonlit].media-widget--large .media-widget-layout {
  grid-template-columns: min(40%, 100cqh) minmax(0, 1fr);
  column-gap: clamp(16px, 4cqw, 24px);
  padding: clamp(16px, 10cqh, 22px);
}
.media-widget[data-moonlit].media-widget--large .media-widget-content {
  grid-template-rows: auto auto auto minmax(0, 1fr);
  align-content: stretch;
  row-gap: clamp(4px, 3cqh, 8px);
}
.media-widget[data-moonlit].media-widget--large .media-widget-text {
  align-self: start;
}
.media-widget[data-moonlit].media-widget--large .media-widget-title {
  font-size: clamp(19px, 11cqh, 22px);
}
.media-widget[data-moonlit].media-widget--large .media-widget-progress {
  width: 90%;
  max-width: 320px;
}
.media-widget[data-moonlit].media-widget--large .media-widget-actions {
  grid-row: 4;
  align-self: end;
  justify-self: end;
}
</style>
