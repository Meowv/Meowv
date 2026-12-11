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
const wide = computed(() => props.size === 'large');
const vinyl = computed(
  () => props.source === 'music' && props.size !== 'small' && props.variant === 'vinyl',
);
const wave = computed(() => props.source === 'radio' && props.size !== 'small');
const playing = computed(() => phase.value === 'playing');
const animated = computed(() => playing.value && documentVisible.value && onScreen.value);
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
  return undefined;
});

function open() {
  if (!props.preview) emit('open-app');
}
function toggle() {
  if (props.preview || loading.value) return;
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
    :inert="preview || undefined"
  >
    <MediaArtworkBackground :src="current?.artwork" :live="source === 'radio'" />
    <div class="media-widget-layout">
      <div class="media-widget-visual">
        <MediaVinylDisc
          v-if="vinyl"
          :src="current?.artwork"
          :active="animated"
          :phase="phase"
          :loading="loading"
          :t="t"
          @toggle="toggle"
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
            size="var(--media-visual-side)"
            eager
            smooth
          />
        </button>
      </div>
      <div class="media-widget-content">
        <button
          type="button"
          class="media-widget-text"
          data-no-drag
          @pointerdown.stop
          @click.stop="open"
        >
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
        <Transition name="media-lyric">
          <p
            v-if="wide && source === 'music' && lyric"
            :key="lyric"
            class="media-widget-lyric"
            :title="lyric"
          >
            {{ lyric }}
          </p>
        </Transition>
        <MediaProgress
          v-if="wide && source === 'music' && current"
          class="media-widget-progress"
          :item-id="current.id"
          :position-ms="preview ? 65000 : playback.positionMs.value"
          :duration-ms="preview ? 240000 : playback.durationMs.value"
          :seekable="!preview && playback.seekable.value"
          :t="t"
          @seek="!preview && playback.seek($event)"
        />
        <MediaWave v-if="wave" class="media-widget-wave" :active="animated" />
        <div class="media-widget-actions">
          <MediaTransport
            class="media-widget-transport"
            :pending="preview ? null : playback.navigationPending.value"
            :phase="phase"
            :loading="loading"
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
</style>
