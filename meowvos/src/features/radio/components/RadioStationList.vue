<script setup lang="ts">
import { useTemplateRef, watch } from 'vue';
import { MediaArtwork, MediaContentState, mediaErrorMessage } from '@/features/media';
import type { StationRow } from '../format';
import { UiIcon } from '@/shared/icons';
import type { MediaPhase } from '@/domain/media';
import type { Translate } from '@/i18n';
import type { RadioStation } from '../services/directory';

const props = defineProps<{
  rows: readonly StationRow[];
  currentUuid: string | null;
  phase: MediaPhase;
  loading: boolean;
  error?: string;
  hasMore: boolean;
  t: Translate;
}>();
const emit = defineEmits<{ play: [station: RadioStation]; retry: []; more: [] }>();
const sentinel = useTemplateRef<HTMLElement>('sentinel');
watch(
  sentinel,
  (node, _, cleanup) => {
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const root = node.closest('.radio-body');
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((entry) => entry.isIntersecting) &&
          node === sentinel.value &&
          props.hasMore &&
          !props.loading &&
          !props.error
        )
          emit('more');
      },
      { root, rootMargin: '0px 0px 220px' },
    );
    observer.observe(node);
    cleanup(() => observer.disconnect());
  },
  { flush: 'post' },
);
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
      v-if="!rows.length"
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
      <li v-for="{ station, subtitle, label } in rows" :key="station.uuid">
        <button
          type="button"
          class="radio-row media-row"
          :class="{ 'is-current': station.uuid === currentUuid }"
          :aria-current="station.uuid === currentUuid ? 'true' : undefined"
          :title="label"
          :aria-label="
            label +
            ' · ' +
            t(
              station.uuid === currentUuid && ['resolving', 'buffering', 'retrying'].includes(phase)
                ? 'media.cancel'
                : station.uuid === currentUuid && phase === 'playing'
                  ? 'media.pause'
                  : station.uuid === currentUuid && phase === 'error'
                    ? 'media.retry'
                    : 'media.play',
            )
          "
          @click="emit('play', station)"
        >
          <MediaArtwork :src="station.iconUrl" icon="radio" :size="42" fit="contain" />
          <span class="media-row-copy">
            <strong>{{ station.name }}</strong>
            <small>{{ subtitle }}</small>
          </span>
          <span class="radio-row-status">{{ statusFor(station) }}</span>
          <UiIcon
            :name="
              station.uuid === currentUuid && ['resolving', 'buffering', 'retrying'].includes(phase)
                ? 'loader'
                : station.uuid === currentUuid && phase === 'playing'
                  ? 'player-pause-filled'
                  : station.uuid === currentUuid && phase === 'error'
                    ? 'refresh'
                    : 'player-play-filled'
            "
            :size="18"
            class="radio-row-play"
          />
        </button>
      </li>
    </ul>
    <p v-if="error && rows.length" class="radio-inline-error" role="status">
      {{ mediaErrorMessage('radio', error, t) }}
      <button type="button" @click="emit('more')">{{ t('radio.retry') }}</button>
    </p>
    <button
      v-if="hasMore && rows.length && !error"
      type="button"
      class="desktop-app-button"
      :disabled="loading"
      @click="emit('more')"
    >
      {{ t('radio.loadMore') }}
    </button>
    <div
      v-if="hasMore && !error && !loading"
      ref="sentinel"
      class="radio-sentinel"
      aria-hidden="true"
    />
    <div v-if="loading && rows.length" role="status" class="radio-loading">
      {{ t('radio.loading') }}
    </div>
  </div>
</template>

<style scoped>
.radio-list-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 var(--media-inset) 16px;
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
  grid-template-columns: 42px minmax(0, 1fr) 58px 24px;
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

.radio-row-status {
  flex: none;
  color: var(--text-muted);
  font-size: var(--text-micro-size);
}

.radio-row-play {
  flex: none;
  color: var(--text-muted);
}

.radio-row.is-current .radio-row-play {
  color: var(--meowv-os-accent);
}

.radio-sentinel {
  height: 1px;
}
.radio-loading {
  text-align: center;
  font-size: var(--text-caption-size);
  color: var(--text-muted);
}
.radio-row-play {
  opacity: 0.48;
}
.radio-row:hover .radio-row-play,
.radio-row.is-current .radio-row-play {
  opacity: 1;
}
@container media-app (min-width:1020px) {
  .radio-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 18px;
  }
}
.radio-inline-error {
  margin: 0;
  padding: 8px;
  font-size: var(--text-caption-size);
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
