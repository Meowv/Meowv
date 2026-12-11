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
    pending?: 'previous' | 'next' | null;
    showPrevious?: boolean;
    showNext?: boolean;
    primaryAction?: 'play' | 'pause' | 'cancel' | 'retry' | 'open';
    primaryDisabled?: boolean;
    size?: 'compact' | 'regular';
    t: Translate;
  }>(),
  { canPrevious: false, canNext: false, size: 'regular', showPrevious: true, showNext: true },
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
      v-if="showPrevious"
      class="media-transport-button"
      :disabled="!canPrevious"
      :aria-busy="pending === 'previous' || undefined"
      :aria-label="t('media.previous')"
      @click.stop="emit('previous')"
    >
      <UiIcon
        :name="pending === 'previous' ? 'loader' : 'player-skip-back'"
        :class="{ 'media-transport-spin': pending === 'previous' }"
        :size="iconSize"
      />
    </button>
    <button
      type="button"
      class="media-transport-button media-transport-primary"
      :disabled="primaryDisabled"
      :aria-label="
        t(
          'media.' +
            (primaryAction ??
              (busy ? 'cancel' : phase === 'error' ? 'retry' : playing ? 'pause' : 'play')),
        )
      "
      :aria-busy="busy || undefined"
      @click.stop="emit('toggle')"
    >
      <UiIcon
        :name="busy ? 'loader' : playing ? 'player-pause' : 'player-play'"
        :size="iconSize + 2"
        :class="{ 'media-transport-spin': busy }"
      />
    </button>
    <button
      type="button"
      v-if="showNext"
      class="media-transport-button"
      :disabled="!canNext"
      :aria-busy="pending === 'next' || undefined"
      :aria-label="t('media.next')"
      @click.stop="emit('next')"
    >
      <UiIcon
        :name="pending === 'next' ? 'loader' : 'player-skip-forward'"
        :class="{ 'media-transport-spin': pending === 'next' }"
        :size="iconSize"
      />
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
  width: var(--transport-button-size, 34px);
  height: var(--transport-button-size, 34px);
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition:
    background-color 120ms ease,
    color 120ms ease,
    transform 120ms ease;
}

.media-transport-button:hover:not(:disabled) {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.media-transport-button:active:not(:disabled) {
  transform: scale(0.94);
}

.media-transport-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.media-transport-primary {
  width: var(--transport-primary-size, 40px);
  height: var(--transport-primary-size, 40px);
  background: var(--meowv-os-control);
  color: var(--text);
}

.media-transport--compact .media-transport-button {
  width: var(--transport-button-size, 28px);
  height: var(--transport-button-size, 28px);
}

.media-transport--compact .media-transport-primary {
  width: var(--transport-primary-size, 32px);
  height: var(--transport-primary-size, 32px);
}

.media-transport-button:focus-visible {
  outline: 2px solid var(--meowv-os-focus);
  outline-offset: 2px;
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
  .media-transport-button {
    transition: none;
    transform: none !important;
  }
  .media-transport-spin {
    animation: none;
  }
}
</style>
