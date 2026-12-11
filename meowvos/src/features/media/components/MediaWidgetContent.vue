<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetSize } from '@/domain/desktop';
import type { MediaItem, MediaSource } from '@/domain/media';
import { MEDIA_PHASE_LABELS } from '@/domain/media';
import type { Translate } from '@/i18n';
import { AppIcon } from '@/shared/icons';
import { useMediaSource } from '../useMediaSource';
import { mediaTime } from '../format';
import MediaArtwork from './MediaArtwork.vue';
import MediaTransport from './MediaTransport.vue';
const props = defineProps<{
  source: MediaSource;
  size: WidgetSize;
  preview?: boolean;
  t: Translate;
}>();
const emit = defineEmits<{ 'open-app': [] }>();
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
  current.value ? props.t(MEDIA_PHASE_LABELS[phase.value]) : props.t(`widget.${props.source}.idle`),
);
const duration = computed(() => (props.preview ? 240000 : source.durationMs.value));
const position = computed(() => (props.preview ? 65000 : source.positionMs.value));
const progress = computed(() =>
  props.source === 'music' &&
  props.size === 'medium' &&
  current.value &&
  Number.isFinite(duration.value) &&
  (duration.value ?? 0) > 0
    ? Math.max(0, Math.min(1, position.value / duration.value!))
    : null,
);
const canPrevious = computed(() => props.preview || source.canPrevious.value);
const canNext = computed(() => props.preview || source.canNext.value);
function open() {
  if (!props.preview) emit('open-app');
}
function toggle() {
  if (!props.preview) {
    if (current.value) void source.toggle();
    else open();
  }
}
</script>
<template>
  <div class="media-widget-shell" :inert="preview || undefined">
    <div class="media-widget" :class="`media-widget--${size}`">
      <button
        type="button"
        class="media-widget-art"
        :aria-label="t('media.openApp')"
        @click.stop="open"
      >
        <MediaArtwork
          v-if="current?.artwork"
          :src="current.artwork"
          :icon="props.source"
          :fit="props.source === 'radio' ? 'contain' : 'cover'"
          :size="size === 'mini' ? 26 : size === 'medium' ? 'clamp(32px, 28cqh, 52px)' : 36"
          eager
        />
        <AppIcon
          v-else
          :name="props.source"
          :size="size === 'mini' ? 26 : size === 'medium' ? 'clamp(32px, 28cqh, 52px)' : 36"
        />
      </button>
      <div v-if="size !== 'mini'" class="media-widget-text">
        <span v-if="size === 'medium'" class="media-widget-kind">{{
          t(`widget.${props.source}`)
        }}</span>
        <strong :title="current?.title">{{
          current?.title ?? t(props.source === 'radio' ? 'radio.choose' : 'music.choose')
        }}</strong>
        <small>{{ current?.subtitle ?? status }}</small>
        <small v-if="current && size === 'medium'">{{ status }}</small>
      </div>
      <div
        v-if="progress !== null"
        class="media-widget-progress"
        :aria-label="
          t('media.progressTime', { current: mediaTime(position), total: mediaTime(duration) })
        "
        role="img"
      >
        <span>{{ mediaTime(position) }}</span><i
          ><b :style="{ transform: `scaleX(${progress})` }" /></i
        ><span>{{ mediaTime(duration) }}</span>
      </div>
      <MediaTransport
        :pending="preview ? null : source.navigationPending.value"
        class="media-widget-actions"
        :phase="phase"
        :can-previous="canPrevious"
        :can-next="canNext"
        :show-previous="size === 'medium' && !!current"
        :show-next="size !== 'mini' && !!current"
        :primary-action="!current ? 'open' : undefined"
        size="compact"
        :t="t"
        @toggle="toggle"
        @previous="!preview && source.previous()"
        @next="!preview && source.next()"
      />
    </div>
  </div>
</template>
<style scoped>
.media-widget-shell {
  container: media-widget / size;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}
.media-widget {
  display: grid;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  gap: 6px;
  padding: 10px;
  overflow: hidden;
  color: var(--text);
}
.media-widget--mini {
  grid-template-rows: minmax(0, 1fr) auto;
  align-items: center;
  justify-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 14px;
  background: var(--meowv-os-tile);
  border: 1px solid var(--meowv-os-divider);
  --transport-primary-size: 24px;
}
.media-widget--small {
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  --transport-primary-size: 30px;
  --transport-button-size: 24px;
}
.media-widget--medium {
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto auto;
  gap: 8px;
  padding: 12px;
  align-items: center;
}
.media-widget-art {
  display: grid;
  place-items: center;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.media-widget-text {
  min-width: 0;
  display: grid;
  gap: 2px;
}
.media-widget-text strong,
.media-widget-text small,
.media-widget-kind {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.media-widget-text strong {
  font-size: 12px;
  line-height: 1.3;
  font-weight: 600;
}
.media-widget-text small,
.media-widget-kind {
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.3;
}
.media-widget--medium .media-widget-art {
  align-self: start;
}
.media-widget--medium .media-widget-text {
  align-self: start;
}
.media-widget--medium .media-widget-actions {
  grid-column: 1 / -1;
  justify-self: center;
  grid-row: 3;
}
.media-widget-progress {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--text-muted);
  font-size: 9px;
  font-variant-numeric: tabular-nums;
}
.media-widget-progress i {
  flex: 1;
  height: 3px;
  border-radius: 999px;
  background: var(--meowv-os-divider);
  overflow: hidden;
}
.media-widget-progress b {
  display: block;
  height: 100%;
  background: var(--meowv-os-accent);
  transform-origin: left center;
}
.media-widget-art:focus-visible {
  outline: 2px solid var(--meowv-os-focus);
  outline-offset: 2px;
  border-radius: 8px;
}
@container media-widget (max-width:180px) {
  .media-widget--small {
    padding: 8px;
    gap: 5px;
  }
  .media-widget--small :deep(.media-transport-button:last-child:not(.media-transport-primary)) {
    display: none;
  }
}

@container media-widget (max-height:145px) {
  .media-widget--medium {
    padding: 8px;
    gap: 5px;
  }
  .media-widget--medium .media-widget-kind {
    display: none;
  }
}
</style>
