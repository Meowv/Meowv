<script setup lang="ts">
import { computed } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';

const props = withDefaults(
  defineProps<{
    phase: MediaPhase;
    canPrevious?: boolean;
    canNext?: boolean;
    size?: 'compact' | 'regular';
    t: Translate;
  }>(),
  { canPrevious: false, canNext: false, size: 'regular' },
);
const emit = defineEmits<{ previous: []; toggle: []; next: [] }>();
const playing = computed(
  () => props.phase === 'playing' || props.phase === 'buffering' || props.phase === 'retrying',
);
const busy = computed(
  () => props.phase === 'resolving' || props.phase === 'buffering' || props.phase === 'retrying',
);
const iconSize = computed(() => (props.size === 'compact' ? 16 : 18));
</script>

<template>
  <div class="media-transport" :class="`media-transport--${size}`">
    <button
      type="button"
      class="media-transport-button"
      :disabled="!canPrevious"
      :aria-label="t('media.previous')"
      @click.stop="emit('previous')"
    >
      <UiIcon name="player-skip-back" :size="iconSize" />
    </button>
    <button
      type="button"
      class="media-transport-button media-transport-primary"
      :aria-label="playing ? t('media.pause') : t('media.play')"
      :aria-busy="busy || undefined"
      @click.stop="emit('toggle')"
    >
      <UiIcon
        :name="busy ? 'loader' : playing ? 'player-pause' : 'player-play'"
        :size="iconSize + 2"
        :class="{ 'media-transport-spin': phase === 'resolving' }"
      />
    </button>
    <button
      type="button"
      class="media-transport-button"
      :disabled="!canNext"
      :aria-label="t('media.next')"
      @click.stop="emit('next')"
    >
      <UiIcon name="player-skip-forward" :size="iconSize" />
    </button>
  </div>
</template>

<style scoped>
.media-transport {
  display: flex;
  align-items: center;
  gap: 4px;
}

.media-transport-button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.media-transport-button:hover:not(:disabled) {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.media-transport-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.media-transport-primary {
  width: 38px;
  height: 38px;
  background: var(--meowv-os-control);
  color: var(--text);
}

.media-transport--compact .media-transport-button {
  width: 30px;
  height: 30px;
}

.media-transport--compact .media-transport-primary {
  width: 32px;
  height: 32px;
}

.media-transport-spin {
  animation: media-spin 900ms linear infinite;
}

@keyframes media-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .media-transport-spin {
    animation: none;
  }
}
</style>
