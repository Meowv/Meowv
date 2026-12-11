<script setup lang="ts">
import { ref } from 'vue';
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
}>();
const emit = defineEmits<{ play: [station: RadioStation]; retry: []; more: [] }>();
const failedIcons = ref(new Set<string>());

function markFailed(uuid: string) {
  failedIcons.value = new Set(failedIcons.value).add(uuid);
}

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
    <p v-if="error && !stations.length" class="radio-state" role="status">
      {{ t('radio.error.' + error) }}
      <button type="button" @click="emit('retry')">{{ t('radio.retry') }}</button>
    </p>
    <p v-else-if="loading && !stations.length" class="radio-state" role="status">
      {{ t('radio.loading') }}
    </p>
    <p v-else-if="!stations.length" class="radio-state" role="status">{{ t('radio.empty') }}</p>
    <ul v-else class="radio-list">
      <li v-for="station in stations" :key="station.uuid">
        <button
          type="button"
          class="radio-row"
          :class="{ 'is-current': station.uuid === currentUuid }"
          :aria-current="station.uuid === currentUuid ? 'true' : undefined"
          @click="emit('play', station)"
        >
          <span class="radio-row-art">
            <img
              v-if="station.iconUrl && !failedIcons.has(station.uuid)"
              :src="station.iconUrl"
              alt=""
              loading="lazy"
              @error="markFailed(station.uuid)"
            />
            <UiIcon v-else name="radio" :size="20" />
          </span>
          <span class="radio-row-text">
            <strong>{{ station.name }}</strong>
            <small>
              {{
                [
                  station.countryCode,
                  station.codec,
                  station.bitrate ? station.bitrate + ' kbps' : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || t('radio.countryUnknown')
              }}
            </small>
          </span>
          <span v-if="statusFor(station)" class="radio-row-status">{{ statusFor(station) }}</span>
          <UiIcon
            :name="
              station.uuid === currentUuid && (phase === 'playing' || phase === 'buffering')
                ? 'player-pause'
                : 'player-play'
            "
            :size="18"
            class="radio-row-play"
          />
        </button>
      </li>
    </ul>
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

.radio-state {
  display: grid;
  place-items: center;
  gap: 10px;
  min-height: 180px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.radio-state button {
  padding: 6px 14px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px;
  background: var(--meowv-os-control);
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
}

.radio-list {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.radio-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 58px;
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
  background: var(--meowv-os-selected);
}

.radio-row-art {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  overflow: hidden;
  border-radius: 10px;
  background: var(--meowv-os-tile);
  color: var(--text-muted);
}

.radio-row-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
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
</style>
