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
  source: 'radio',
  id: 'preview',
  title: props.t('media.sample.radio'),
  subtitle: props.t('media.sample.radioSubtitle'),
  live: true,
}));

const current = computed<MediaItem | null>(() => {
  if (props.preview) return sample.value;
  return media.item?.source === 'radio' ? media.item : null;
});
const phase = computed(() => (props.preview ? 'paused' : media.phase));
const busy = computed(
  () => phase.value === 'resolving' || phase.value === 'buffering' || phase.value === 'retrying',
);
const playing = computed(() => phase.value === 'playing' || phase.value === 'buffering');
const status = computed(() =>
  current.value ? props.t(MEDIA_PHASE_LABELS[phase.value]) : props.t('widget.radio.idle'),
);

function open() {
  if (!props.preview) emit('open-app', 'radio');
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
  <div class="radio-widget" :class="`radio-widget--${size}`">
    <button
      type="button"
      class="radio-widget-art"
      :aria-label="t('widget.radio.open')"
      @click.stop="open"
    >
      <MediaArtwork :src="current?.artwork" icon="radio" :size="size === 'mini' ? 34 : 48" />
    </button>
    <div v-if="size !== 'mini'" class="radio-widget-text">
      <strong>{{ current?.title ?? t('widget.radio') }}</strong>
      <small>{{ current?.subtitle ?? status }}</small>
      <small v-if="current" class="radio-widget-status">{{ status }}</small>
    </div>
    <div class="radio-widget-actions">
      <button
        type="button"
        class="radio-widget-button"
        :aria-label="playing ? t('media.pause') : t('media.play')"
        @click.stop="toggle"
      >
        <UiIcon
          :name="busy ? 'loader' : playing ? 'player-pause' : 'player-play'"
          :size="size === 'mini' ? 16 : 18"
          :class="{ 'radio-widget-spin': phase === 'resolving' }"
        />
      </button>
      <button
        v-if="size !== 'mini'"
        type="button"
        class="radio-widget-button"
        :aria-label="t('media.next')"
        @click.stop="next"
      >
        <UiIcon name="player-skip-forward" :size="16" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.radio-widget {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 100%;
  padding: 10px;
  min-width: 0;
}

.radio-widget--mini {
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  padding: 6px;
}

.radio-widget--medium {
  align-items: flex-start;
  flex-wrap: wrap;
}

.radio-widget-art {
  display: grid;
  place-items: center;
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.radio-widget-text {
  display: grid;
  flex: 1;
  gap: 1px;
  min-width: 0;
}

.radio-widget-text strong {
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radio-widget-text small {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radio-widget--medium .radio-widget-text {
  margin-top: 2px;
}

.radio-widget--medium .radio-widget-actions {
  width: 100%;
  justify-content: flex-end;
}

.radio-widget-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 2px;
}

.radio-widget-button {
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

.radio-widget--mini .radio-widget-button {
  width: 24px;
  height: 24px;
}

.radio-widget-spin {
  animation: radio-widget-spin 900ms linear infinite;
}

@keyframes radio-widget-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .radio-widget-spin {
    animation: none;
  }
}
</style>
