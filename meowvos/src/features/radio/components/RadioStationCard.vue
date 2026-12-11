<script setup lang="ts">
import { computed, ref } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { RadioStation } from '../services/directory';

const props = defineProps<{
  station: RadioStation | null;
  phase: MediaPhase;
  playing: boolean;
  t: Translate;
}>();
const emit = defineEmits<{ play: []; previous: []; next: [] }>();
const failed = ref(false);
const busy = computed(
  () => props.phase === 'resolving' || props.phase === 'buffering' || props.phase === 'retrying',
);
const active = computed(
  () => props.playing && (props.phase === 'playing' || props.phase === 'buffering' || busy.value),
);
</script>

<template>
  <div class="radio-card">
    <div class="radio-card-art">
      <img
        v-if="station?.iconUrl && !failed"
        :src="station.iconUrl"
        alt=""
        @error="failed = true"
      />
      <UiIcon v-else name="radio" :size="64" />
    </div>
    <h2>{{ station?.name ?? t('radio.choose') }}</h2>
    <p>
      {{
        [station?.countryCode, station?.codec, station?.bitrate ? station.bitrate + ' kbps' : null]
          .filter(Boolean)
          .join(' · ') || t('radio.pickHint')
      }}
    </p>
    <div class="radio-card-actions">
      <button
        type="button"
        class="radio-card-step"
        :aria-label="t('radio.cardPrevious')"
        @click="emit('previous')"
      >
        <UiIcon name="chevron-left" :size="18" />
      </button>
      <button
        type="button"
        class="radio-card-play"
        :aria-label="active ? t('radio.pause') : t('radio.play')"
        @click="emit('play')"
      >
        <UiIcon
          :name="busy ? 'loader' : active ? 'player-pause' : 'player-play'"
          :size="24"
          :class="{ 'radio-card-spin': phase === 'resolving' }"
        />
      </button>
      <button
        type="button"
        class="radio-card-step"
        :aria-label="t('radio.cardNext')"
        @click="emit('next')"
      >
        <UiIcon name="chevron-right" :size="18" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.radio-card {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 28px 24px 32px;
  text-align: center;
}

.radio-card-art {
  display: grid;
  place-items: center;
  width: min(210px, 52%);
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 24px;
  background: var(--meowv-os-tile);
  box-shadow: 0 16px 40px light-dark(rgb(24 38 60 / 18%), rgb(0 0 0 / 45%));
  color: var(--text-muted);
}

.radio-card-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.radio-card h2 {
  margin: 16px 0 0;
  font-size: 19px;
  font-weight: 600;
}

.radio-card p {
  margin: 0;
  color: var(--text-subtle);
  font-size: 12px;
}

.radio-card-actions {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 16px;
}

.radio-card-step {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.radio-card-step:hover {
  background: var(--meowv-os-hover);
}

.radio-card-play {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border: 0;
  border-radius: 999px;
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
  cursor: pointer;
}

.radio-card-spin {
  animation: radio-spin 900ms linear infinite;
}

@keyframes radio-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .radio-card-spin {
    animation: none;
  }
}
</style>
