<script setup lang="ts">
import { computed } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';

const props = defineProps<{
  volume: number;
  muted: boolean;
  t: Translate;
  compact?: boolean;
}>();
const emit = defineEmits<{ 'update:volume': [value: number]; 'toggle-mute': [] }>();
const percent = computed(() => Math.round((props.muted ? 0 : props.volume) * 100));
</script>

<template>
  <div class="media-volume" :class="{ 'media-volume--compact': compact }">
    <button
      type="button"
      class="media-volume-button"
      :aria-label="t(muted ? 'media.unmute' : 'media.mute')"
      :aria-pressed="muted"
      data-no-drag
      @pointerdown.stop
      @click.stop="emit('toggle-mute')"
    >
      <UiIcon :name="muted || volume === 0 ? 'volume-off' : 'volume'" :size="compact ? 15 : 16" />
    </button>
    <input
      class="media-volume-range"
      type="range"
      min="0"
      max="100"
      step="1"
      :value="percent"
      :style="{ '--volume-level': percent + '%' }"
      :aria-label="t('media.volume')"
      :aria-valuetext="t('media.volumePercent', { percent })"
      data-no-drag
      @pointerdown.stop
      @click.stop
      @input="emit('update:volume', Number(($event.target as HTMLInputElement).value) / 100)"
    />
  </div>
</template>

<style scoped>
.media-volume {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.media-volume-button {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--media-secondary, var(--text-secondary));
  cursor: pointer;
}

.media-volume-button:hover {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.media-volume-range {
  --fill: var(--media-progress-fill, currentColor);
  --track: var(--media-progress-track, var(--meowv-os-divider));
  width: clamp(102px, 15cqw, 160px);
  min-width: 48px;
  height: 26px;
  margin: 0;
  appearance: none;
  background: none;
  cursor: pointer;
  touch-action: none;
  color: inherit;
}
.media-volume-range::-webkit-slider-runnable-track {
  height: 3px;
  border-radius: 8px;
  background: linear-gradient(
    to right,
    var(--fill) var(--volume-level),
    var(--track) var(--volume-level)
  );
}
.media-volume-range::-webkit-slider-thumb {
  appearance: none;
  border-radius: 50%;
  width: 10px;
  height: 10px;
  margin-top: -3.5px;
  background: var(--fill);
}
.media-volume-range::-moz-range-track,
.media-volume-range::-moz-range-progress {
  height: 3px;
  border-radius: 8px;
  background: var(--track);
}
.media-volume-range::-moz-range-progress {
  background: var(--fill);
}
.media-volume-range::-moz-range-thumb {
  width: 10px;
  height: 10px;
  border: none;
  border-radius: 50%;
  background: var(--fill);
}
.media-volume--compact .media-volume-range {
  width: 72px;
}
.media-volume-button:focus-visible,
.media-volume-range:focus-visible {
  background: var(--meowv-os-hover);
}
</style>
