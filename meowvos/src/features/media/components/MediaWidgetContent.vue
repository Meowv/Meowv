<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from 'vue';
import type { WidgetSize } from '@/domain/desktop';
import { MEDIA_PHASE_LABELS, type MediaSource } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { ArtworkTheme } from '../artworkTheme';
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
const wide = computed(() => props.source === 'music' && props.size === 'large');
const vinyl = computed(
  () => props.source === 'music' && props.size !== 'small' && props.variant === 'vinyl',
);
const wave = computed(() => props.source === 'radio' && props.size !== 'small');
const layoutSize = computed(() =>
  props.size === 'small' ? 'small' : wide.value ? 'large' : 'medium',
);
const theme = shallowRef<ArtworkTheme | null>(null);
const visible = computed(() => onScreen.value && documentVisible.value);
const playing = computed(() => phase.value === 'playing');
const animated = computed(() => playing.value && visible.value);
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
  if (!wide.value || !current.value || error.value) return '';
  return props.lyric?.trim() ?? '';
});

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
  if (playback.initialLoadFailed.value) void playback.retryInitialization();
  else void playback.toggleSource();
}
</script>

<template>
  <div
    ref="root"
    class="media-widget media-themed"
    :class="[`media-widget--${layoutSize}`, { 'has-wave': wave }]"
    :style="{ '--media-artwork-hue': theme?.primary }"
    :data-media-phase="phase"
    :data-media-variant="vinyl ? 'vinyl' : wave ? 'waveform' : 'artwork'"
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
          :class="{ 'media-widget-art--vinyl': vinyl }"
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
        <p v-if="lyricText" class="media-widget-lyric" :title="lyricText">
          {{ lyricText }}
        </p>
        <MediaProgress
          v-if="wide && current"
          class="media-widget-progress"
          data-no-open-app
          :item-id="current.id"
          :position-ms="preview ? 65000 : playback.positionMs.value"
          :duration-ms="preview ? 240000 : playback.durationMs.value"
          :seekable="false"
          read-only
          :t="t"
        />
        <MediaWave v-if="wave" class="media-widget-wave" :active="playing" widget />
        <div class="media-widget-actions">
          <MediaTransport
            class="media-widget-transport"
            :pending="preview ? null : playback.navigationPending.value"
            :phase="phase"
            :primary-disabled="playDisabled"
            :source="source"
            :size="layoutSize === 'small' ? 'compact' : 'regular'"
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
  --media-ink: light-dark(#161a20, #f7f8fa);
  --media-secondary: light-dark(#282e36, #ebedf1);
  --media-caption: var(--media-secondary);
  --media-button: light-dark(rgb(19 25 34 / 9%), rgb(245 249 255 / 12%));
  --media-button-hover: light-dark(rgb(19 25 34 / 15%), rgb(245 249 255 / 18%));
  --media-accent: light-dark(
    color-mix(in srgb, var(--media-artwork-hue, #555c66) 30%, #192027),
    color-mix(in srgb, var(--media-artwork-hue, #9ba1a9) 30%, #fff)
  );
  --media-accent-ink: light-dark(#fff, #13171c);
  --media-progress-track: light-dark(rgb(19 25 34 / 23%), rgb(245 249 255 / 26%));
  --media-progress-fill: var(--media-accent);
  --transport-primary-background: var(--media-accent);
  --transport-primary-color: var(--media-accent-ink);
  --transport-primary-hover: color-mix(in srgb, var(--media-accent) 88%, var(--media-accent-ink));
  --transport-focus: var(--media-accent);
}
.media-widget-layout {
  box-sizing: border-box;
  display: grid;
  grid-template: 'visual' minmax(0, 1fr) 'text' auto 'actions' auto / minmax(0, 1fr);
  gap: clamp(3px, 2.5cqh, 6px);
  width: 100%;
  height: 100%;
  padding: clamp(5px, 4.5cqh, 12px) clamp(8px, 4cqw, 14px);
  --transport-button-size: clamp(28px, 22cqh, 40px);
  --transport-primary-size: clamp(32px, 23cqh, 44px);
}
.media-widget-visual {
  grid-area: visual;
  container: media-visual / size;
  display: grid;
  place-items: center;
  min-width: 0;
  min-height: 0;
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
  --media-visual-side: min(100cqw, 100cqh);
  --artwork-radius: calc(var(--media-visual-side) * 0.15);
  --artwork-background: var(--media-button);
  --artwork-color: var(--media-secondary);
  display: grid;
  place-items: center;
  border-radius: var(--artwork-radius);
}
.media-widget-art--vinyl {
  border-radius: 50%;
}
.media-widget-art:focus-visible,
.media-widget-text:focus-visible {
  outline: 2px solid var(--media-accent);
  outline-offset: 1px;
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
  font-size: clamp(12px, 9cqh, 17px);
  font-weight: 600;
  line-height: 1.15;
}
.media-widget-subtitle {
  display: flex;
  gap: 0.55em;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  color: var(--media-secondary);
  font-size: clamp(10px, 7cqh, 13px);
  line-height: 1.2;
}
.media-widget-subtitle-text,
.media-widget-lyric {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.media-widget-live {
  flex: none;
  font-size: 0.85em;
}
.media-widget-live::before {
  content: '';
  display: inline-block;
  width: 0.42em;
  height: 0.42em;
  margin-inline-end: 0.35em;
  border-radius: 50%;
  vertical-align: 0.1em;
  background: var(--media-accent);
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
  display: flex;
  justify-content: center;
  min-width: 0;
}
.media-widget--small .media-widget-content,
.media-widget--large .media-widget-content {
  grid-area: content;
  display: grid;
  gap: clamp(2px, 3cqh, 7px);
  align-content: center;
  min-width: 0;
  min-height: 0;
}
.media-widget--small .media-widget-text,
.media-widget--large .media-widget-text,
.has-wave .media-widget-text {
  justify-items: start;
  text-align: start;
}
.media-widget--small .media-widget-text,
.media-widget--large .media-widget-text,
.media-widget--small .media-widget-actions,
.media-widget--large .media-widget-actions {
  grid-area: auto;
}
.media-widget--small .media-widget-actions,
.media-widget--large .media-widget-actions {
  justify-content: start;
}
.media-widget--small .media-widget-layout {
  --compact-art: min(68cqh, 27cqw, 64px);
  --transport-button-size: clamp(24px, 39cqh, 30px);
  --transport-primary-size: clamp(24px, 44cqh, 34px);
  grid-template: 'visual content' minmax(0, 1fr) / var(--compact-art) minmax(0, 1fr);
  gap: clamp(6px, 4cqw, 12px);
  padding: clamp(2px, 6cqh, 8px) clamp(6px, 5cqw, 14px);
}
.media-widget--small .media-widget-title {
  font-size: clamp(10px, 18cqh, 14px);
}
.media-widget--small .media-widget-subtitle {
  font-size: clamp(9px, 15cqh, 12px);
}
.media-widget--large .media-widget-layout {
  grid-template: 'visual content' minmax(0, 1fr) / 39% minmax(0, 1fr);
  gap: clamp(8px, 3cqw, 22px);
  padding: clamp(7px, 7cqh, 18px);
}
.media-widget--large .media-widget-art {
  --media-visual-side: min(100cqw, 88cqh);
}
.media-widget--large .media-widget-title {
  font-size: clamp(14px, 11cqh, 20px);
}
.media-widget-lyric {
  margin: 0;
  color: var(--media-caption);
  font-size: clamp(10px, 7cqh, 13px);
  line-height: 1.2;
}
.media-widget-progress {
  max-width: 340px;
}
.has-wave .media-widget-layout {
  grid-template:
    'visual text' minmax(0, 1fr)
    'wave wave' clamp(12px, 12cqh, 22px)
    'actions actions' auto / min(32%, 72px) minmax(0, 1fr);
  column-gap: clamp(7px, 5cqw, 13px);
}
.has-wave .media-widget-art {
  --media-visual-side: min(100cqw, 88cqh);
}
.media-widget-wave {
  grid-area: wave;
  justify-self: center;
  width: 74%;
}
@container media-widget (max-height: 112px) {
  .media-widget--medium .media-widget-layout,
  .media-widget--large .media-widget-layout {
    --transport-button-size: 26px;
    --transport-primary-size: 30px;
    padding-block: 5px;
  }
  .media-widget--large .media-widget-content {
    gap: 1px;
  }
  .media-widget--large .media-widget-title,
  .media-widget--large .media-widget-subtitle {
    line-height: 1.05;
  }
}
@container media-widget (max-height: 100px) {
  .media-widget--medium[data-media-variant='vinyl'] .media-widget-layout {
    grid-template: 'visual content' minmax(0, 1fr) / 27% minmax(0, 1fr);
    padding-inline: 5px;
    gap: 4px;
    --transport-button-size: 24px;
    --transport-primary-size: 26px;
  }
  .media-widget--medium[data-media-variant='vinyl'] .media-widget-content {
    display: grid;
    grid-area: content;
    align-content: center;
    gap: 2px;
    min-width: 0;
  }
  .media-widget--medium[data-media-variant='vinyl'] .media-widget-text,
  .media-widget--medium[data-media-variant='vinyl'] .media-widget-actions {
    grid-area: auto;
  }
}
@container media-widget (max-height: 83px) {
  .media-widget--large .media-widget-content {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .media-widget--large .media-widget-text,
  .media-widget-lyric,
  .media-widget-progress {
    grid-column: 1;
  }
  .media-widget--large .media-widget-actions {
    grid-area: 1 / 2 / span 3;
    align-items: center;
  }
}
@container media-widget (max-height: 56px) {
  .media-widget--small .media-widget-title,
  .media-widget--small .media-widget-subtitle {
    line-height: 1.1;
  }
  .media-widget--small .media-widget-layout {
    padding-block: 2px;
  }
  .media-widget--small .media-widget-content {
    gap: 0;
  }
  .media-widget--small .media-widget-text {
    gap: 0;
  }
}
@container media-widget (max-height: 44px) {
  .media-widget--small .media-widget-layout {
    padding-block: 0;
  }
  .media-widget--small .media-widget-title {
    font-size: clamp(8px, 23cqh, 10px);
    line-height: 1;
  }
  .media-widget--small .media-widget-subtitle {
    font-size: clamp(7px, 20cqh, 9px);
    line-height: 1;
  }
}
</style>
