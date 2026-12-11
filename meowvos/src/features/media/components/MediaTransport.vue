<script setup lang="ts">
import { computed } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { UiIconName } from '@/shared/icons/types';
import type { MediaPhase, MediaSource } from '@/domain/media';
import type { Translate } from '@/i18n';

const props = withDefaults(
  defineProps<{
    phase: MediaPhase;
    source?: MediaSource;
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
  {
    canPrevious: false,
    canNext: false,
    size: 'regular',
    showPrevious: true,
    showNext: true,
  },
);
const emit = defineEmits<{ previous: []; toggle: []; next: [] }>();
const busy = computed(
  () => props.phase === 'resolving' || props.phase === 'buffering' || props.phase === 'retrying',
);
const action = computed(
  () =>
    props.primaryAction ??
    (busy.value
      ? 'cancel'
      : props.phase === 'error'
        ? 'retry'
        : props.phase === 'playing'
          ? 'pause'
          : 'play'),
);
const actionIcons = {
  play: 'player-play',
  pause: 'player-pause',
  cancel: 'loader',
  retry: 'refresh',
  open: 'open-external',
} as const satisfies Record<typeof action.value, UiIconName>;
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
      :aria-label="t(source ? `media.${source}Previous` : 'media.previous')"
      data-no-drag
      @pointerdown.stop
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
      :aria-label="t('media.' + action)"
      :aria-busy="action === 'cancel' || undefined"
      data-no-drag
      @pointerdown.stop
      @click.stop="emit('toggle')"
    >
      <UiIcon
        :name="actionIcons[action]"
        :class="{
          'media-transport-spin': action === 'cancel',
          'transport-primary-icon': action === 'play' || action === 'pause',
        }"
        :size="iconSize + 2"
      />
    </button>
    <button
      type="button"
      v-if="showNext"
      class="media-transport-button"
      :disabled="!canNext"
      :aria-busy="pending === 'next' || undefined"
      :aria-label="t(source ? `media.${source}Next` : 'media.next')"
      data-no-drag
      @pointerdown.stop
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
  color: var(--media-secondary, var(--text-secondary));
  cursor: pointer;
  transition:
    background-color 120ms ease,
    color 120ms ease,
    transform 120ms ease;
}

.media-transport-button:hover:not(:disabled) {
  background: var(--media-button-hover, var(--meowv-os-hover));
  color: var(--media-ink, var(--text));
}

.media-transport-button:active:not(:disabled) {
  transform: scale(0.96);
}

.media-transport-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.media-transport-primary {
  width: var(--transport-primary-size, 40px);
  height: var(--transport-primary-size, 40px);
  background: var(--transport-primary-background, var(--media-button, var(--meowv-os-control)));
  color: var(--transport-primary-color, var(--media-ink, var(--text)));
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
  outline: 2px solid var(--transport-focus, var(--meowv-os-accent));
  outline-offset: 1px;
}
.media-transport-primary:hover:not(:disabled) {
  background: var(--transport-primary-hover, var(--media-button-hover, var(--meowv-os-hover)));
  color: var(--transport-primary-color, var(--media-ink, var(--text)));
}

.transport-primary-icon:not(.media-transport-spin) :deep(path:not([stroke='none'])) {
  fill: currentColor;
}
.media-transport-spin {
  animation: media-spin 900ms linear infinite;
}
:global([inert] .media-transport-spin),
:global([data-dragging] .media-transport-spin) {
  animation-play-state: paused;
}
:global([data-media-hidden] .media-transport-spin) {
  animation-play-state: paused;
}

@keyframes media-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .media-transport-button {
    transition: none;
  }
  .media-transport-button:active:not(:disabled) {
    transform: none;
  }
  .media-transport-spin {
    animation: none;
  }
}
</style>
