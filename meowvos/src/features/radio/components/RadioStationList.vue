<script setup lang="ts">
import { MediaArtwork, MediaContentState, mediaErrorMessage } from '@/features/media';
import { stationSubtitle } from '../format';
import { UiIcon } from '@/shared/icons';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { RadioStation } from '../services/directory';

const props = defineProps<{
  stations: readonly RadioStation[];
  currentUuid: string | null;
  phase: MediaPhase;
  loading: boolean;
  error?: string;
  hasMore: boolean;
  t: Translate;
  language: string;
}>();
const emit = defineEmits<{ play: [station: RadioStation]; retry: []; more: [] }>();
function statusFor(station: RadioStation): string | undefined {
  if (station.uuid !== props.currentUuid) return undefined;
  if (props.phase === 'playing') return props.t('radio.playing');
  if (props.phase === 'paused') return props.t('radio.paused');
  if (props.phase === 'buffering') return props.t('radio.buffering');
  if (props.phase === 'resolving') return props.t('radio.resolving');
  if (props.phase === 'retrying') return props.t('radio.retrying');
  if (props.phase === 'error') return props.t('radio.failed');
  return undefined;
}
</script>

<template>
  <div class="radio-list-wrap">
    <MediaContentState
      v-if="!stations.length"
      :kind="error ? 'error' : loading ? 'loading' : 'empty'"
      :title="
        error
          ? mediaErrorMessage('radio', error, t)
          : loading
            ? t('radio.loading')
            : t('radio.empty')
      "
      :action-label="error ? t('radio.retry') : undefined"
      @action="emit('retry')"
    />
    <ul v-else class="radio-list">
      <li v-for="station in stations" :key="station.uuid">
        <button
          type="button"
          class="radio-row"
          :class="{ 'is-current': station.uuid === currentUuid }"
          :aria-current="station.uuid === currentUuid ? 'true' : undefined"
          :aria-label="
            station.name +
            ' · ' +
            t(
              station.uuid === currentUuid && ['resolving', 'buffering', 'retrying'].includes(phase)
                ? 'media.cancel'
                : station.uuid === currentUuid && phase === 'playing'
                  ? 'media.pause'
                  : 'media.play',
            )
          "
          @click="emit('play', station)"
        >
          <MediaArtwork :src="station.iconUrl" icon="radio" :size="38" fit="contain" />
          <span class="radio-row-text">
            <strong>{{ station.name }}</strong>
            <small>{{ stationSubtitle(station, language) }}</small>
          </span>
          <span class="radio-row-status">{{ statusFor(station) }}</span>
          <UiIcon
            :name="
              station.uuid === currentUuid && ['resolving', 'buffering', 'retrying'].includes(phase)
                ? 'loader'
                : station.uuid === currentUuid && phase === 'playing'
                  ? 'player-pause'
                  : 'player-play'
            "
            :size="18"
            class="radio-row-play"
          />
        </button>
      </li>
    </ul>
    <p v-if="error && stations.length" class="radio-inline-error" role="status">
      {{ mediaErrorMessage('radio', error, t) }}
      <button type="button" @click="emit('more')">{{ t('radio.retry') }}</button>
    </p>
    <button
      v-if="hasMore && stations.length"
      type="button"
      class="radio-more"
      :disabled="loading"
      @click="emit('more')"
    >
      {{ loading ? t('radio.loading') : t('radio.loadMore') }}
    </button>
  </div>
</template>

<style scoped>
.radio-list-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 18px 12px;
}

.radio-list {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.radio-row {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr) 58px 24px;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 54px;
  padding: 7px 10px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  color: var(--text);
  text-align: start;
  cursor: pointer;
}

.radio-row:hover {
  background: var(--meowv-os-hover);
}

.radio-row.is-current {
  box-shadow: inset 2px 0 var(--meowv-os-accent);
  background: var(--meowv-os-selected);
}

.radio-row-text {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.radio-row-text strong {
  overflow: hidden;
  font-size: 13px;
  font-weight: 550;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radio-row-text small {
  overflow: hidden;
  color: var(--text-subtle);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.radio-row-status {
  flex: none;
  color: var(--text-muted);
  font-size: 11px;
}

.radio-row-play {
  flex: none;
  color: var(--text-muted);
}

.radio-row.is-current .radio-row-play {
  color: var(--meowv-os-accent);
}

.radio-more {
  align-self: center;
  padding: 7px 18px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}

.radio-more:disabled {
  opacity: 0.6;
  cursor: default;
}

.radio-row {
  transition: background 120ms ease;
}
.radio-row:focus-visible {
  background: var(--meowv-os-hover);
}
.radio-inline-error {
  margin: 0;
  padding: 8px;
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
}
.radio-inline-error button {
  border: 0;
  color: var(--text);
  background: transparent;
  cursor: pointer;
  text-decoration: underline;
}
@container media-app (max-width:580px) {
  .radio-list-wrap {
    padding-inline: 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .radio-row {
    transition: none;
  }
}
</style>
