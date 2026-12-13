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
  width: 84px;
  min-width: 48px;
  accent-color: var(--media-progress-fill, var(--meowv-os-accent));
  cursor: pointer;
}

.media-volume--compact .media-volume-range {
  width: 64px;
}

.media-volume-button:focus-visible,
.media-volume-range:focus-visible {
  background: var(--meowv-os-hover);
}
</style>
