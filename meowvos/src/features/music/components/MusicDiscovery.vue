<script setup lang="ts">
import { computed, watch } from 'vue';
import {
  MediaArtwork,
  MediaArtworkBackground,
  MediaContentState,
  mediaErrorMessage,
  useMediaSource,
} from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';
import { useMusicStore } from '../store';
import type { MusicTrack } from '../types';

defineProps<{ t: Translate }>();
defineEmits<{ select: [section: 'daily' | 'radio' | 'chart'] }>();
const music = useMusicStore();
const { item, phase } = useMediaSource('music');
const covers = computed(() =>
  [
    ...new Set(
      music.recommend.items.map((track) => track.coverUrl).filter((src): src is string => !!src),
    ),
  ].slice(0, 3),
);
// 猜你喜欢没有返回歌曲时，显示已有每日榜单入口。
const showChart = computed(
  () => music.radio.loaded && !music.radio.items.length && !music.radio.error,
);
watch(
  showChart,
  (visible) => {
    if (visible && !music.chart && !music.chartLoading) void music.loadChart();
  },
  { immediate: true },
);
const groups = computed(() =>
  (
    [
      { section: 'daily', feed: music.recommend, tracks: music.recommend.items.slice(0, 6) },
      { section: 'radio', feed: music.radio, tracks: music.radio.items.slice(0, 6) },
    ] as const
  ).filter((group) => group.section !== 'radio' || !showChart.value),
);
function action(track: MusicTrack) {
  if (track.availability === 'unavailable') return 'music.unavailable';
  if (item.value?.id !== track.id) return 'media.play';
  if (phase.value === 'playing') return 'media.pause';
  if (phase.value === 'error') return 'media.retry';
  return ['buffering', 'resolving', 'retrying'].includes(phase.value)
    ? 'media.cancel'
    : 'media.play';
}
</script>
<template>
  <div class="discovery">
    <section v-for="{ section, feed, tracks } in groups" :key="section">
      <header v-if="section === 'daily' && tracks.length" class="daily-feature media-themed">
        <MediaArtworkBackground widget :src="covers[1] ?? covers[0]" />
        <div>
          <button class="group-link" type="button" @click="$emit('select', section)">
            {{ t('music.daily') }} <UiIcon name="chevron-right" />
          </button>
          <small>{{ t('music.trackCount', { count: feed.items.length }) }}</small>
          <button
            type="button"
            class="play-all"
            :disabled="!music.dailyTrack"
            @click="music.playAll(feed.items)"
          >
            <UiIcon name="player-play-filled" :size="15" />{{ t('music.playAll') }}
          </button>
        </div>
        <button
          v-if="covers.length"
          class="sleeves"
          type="button"
          :aria-label="t('music.daily')"
          @click="$emit('select', section)"
        >
          <MediaArtwork v-for="src in covers" :key="src" :src="src" eager size="var(--cover)" />
        </button>
      </header>
      <button v-else class="group-link" type="button" @click="$emit('select', section)">
        {{ t('music.' + section) }} <UiIcon name="chevron-right" :size="16" />
      </button>
      <MediaContentState
        v-if="!tracks.length"
        :class="{ 'discovery-status': !feed.loading }"
        :kind="feed.loading ? 'loading' : feed.error ? 'error' : 'empty'"
        :title="
          feed.loading
            ? t('music.loading')
            : feed.error
              ? mediaErrorMessage('music', feed.error, t)
              : t('music.empty')
        "
        :action-label="t('music.retry')"
        @action="music.loadFeed(section === 'daily' ? 'recommend' : 'radio')"
      />
      <div v-else class="picks">
        <button
          type="button"
          v-for="track in tracks"
          :key="track.id"
          class="media-row"
          :disabled="track.availability === 'unavailable'"
          :aria-current="item?.id === track.id || undefined"
          :aria-label="track.title + ' · ' + t(action(track))"
          @click="music.playTrack(track, feed.items)"
        >
          <MediaArtwork :src="track.coverUrl ?? undefined" :size="44" />
          <span class="media-row-copy"
            ><strong>{{ track.title }}</strong
            ><small>{{ track.artists.join(' / ') || t('music.artistUnknown') }}</small></span
          >
          <UiIcon
            v-if="item?.id === track.id"
            :name="
              phase === 'playing'
                ? 'player-pause-filled'
                : phase === 'error'
                  ? 'refresh'
                  : action(track) === 'media.cancel'
                    ? 'loader'
                    : 'player-play-filled'
            "
            :size="16"
          />
        </button>
      </div>
    </section>
    <section v-if="showChart">
      <button class="group-link" type="button" @click="$emit('select', 'chart')">
        {{ t('music.chart') }} <UiIcon name="chevron-right" :size="16" />
      </button>
      <div v-if="music.chart?.items.length" class="chart-shelf">
        <button
          type="button"
          v-for="track in music.chart.items.slice(0, 6)"
          :key="track.id"
          :disabled="track.availability === 'unavailable'"
          :aria-current="item?.id === track.id || undefined"
          :aria-label="track.title + ' · ' + t(action(track))"
          @click="music.playTrack(track, music.chart.items)"
        >
          <MediaArtwork :src="track.coverUrl ?? undefined" size="100%" />
          <strong>{{ track.title }}</strong>
          <small>{{ track.artists.join(' / ') || t('music.artistUnknown') }}</small>
        </button>
      </div>
      <MediaContentState
        v-else
        class="discovery-status"
        :kind="music.chartLoading ? 'loading' : music.chartError ? 'error' : 'empty'"
        :title="
          music.chartLoading
            ? t('music.loading')
            : music.chartError
              ? mediaErrorMessage('music', music.chartError, t)
              : t('music.empty')
        "
        :action-label="t('music.retry')"
        @action="music.loadChart()"
      />
    </section>
  </div>
</template>
<style scoped>
.discovery {
  container: discovery / inline-size;
  display: grid;
  gap: 22px;
  padding: 0 var(--media-inset) 24px;
}
.discovery section {
  min-width: 0;
}
.discovery button {
  display: flex;
  align-items: center;
  gap: 6px;
  border: 0;
  cursor: pointer;
  color: inherit;
  background: transparent;
}
.daily-feature {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  overflow: hidden;
  border-radius: 16px;
  padding: 18px clamp(16px, 4cqw, 40px);
  --cover: clamp(82px, 16cqw, 128px);
}
button.group-link {
  padding: 0;
  font-size: var(--text-headline-size);
  font-weight: var(--font-weight-semibold);
}
.group-link:hover {
  text-decoration: underline;
}
.daily-feature .group-link {
  font-size: clamp(20px, 3.4cqw, 28px);
}
.daily-feature small {
  display: block;
  color: var(--media-secondary);
  margin-top: 3px;
  font-size: var(--text-caption-size);
}
button.play-all {
  margin-top: 14px;
  padding: 7px 15px;
  border-radius: 20px;
  color: light-dark(white, #161a20);
  background: var(--media-ink);
  font-size: var(--text-caption-size);
  font-weight: 600;
}
button.play-all:hover {
  opacity: 0.86;
}
button.sleeves {
  display: grid;
  grid-template-columns: repeat(2, calc(var(--cover) * 0.56)) var(--cover);
  gap: 0;
  padding: 0;
  direction: rtl;
  --artwork-radius: 10px;
}
.sleeves > * {
  grid-row: 1;
  box-shadow: 0 4px 14px #0003;
}
.sleeves > :first-child {
  grid-column: 3;
  z-index: 2;
}
.sleeves > :nth-child(2) {
  grid-column: 2;
  z-index: 1;
  transform: scale(0.9);
}
.sleeves > :nth-child(3) {
  grid-column: 1;
  transform: scale(0.8);
}
.picks {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 16px;
  margin-top: 10px;
}
.picks button {
  gap: 12px;
  text-align: start;
  padding: 6px 8px;
  min-width: 0;
}
.picks button:disabled {
  opacity: 0.55;
  cursor: default;
}
@container discovery (max-width:500px) {
  .daily-feature {
    padding: 14px;
  }
  button.sleeves {
    display: flex;
  }
  .sleeves > :not(:first-child) {
    display: none;
  }
  .picks {
    grid-template-columns: minmax(0, 1fr);
  }
  .picks button:nth-child(n + 4) {
    display: none;
  }
}
@container discovery (min-width:960px) {
  .picks {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.discovery-status {
  min-height: 70px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
}
.chart-shelf {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 16px;
  margin-top: 12px;
}
.chart-shelf button {
  display: grid;
  gap: 4px;
  min-width: 0;
  padding: 0;
  text-align: start;
  border-radius: 10px;
}
.chart-shelf button:hover strong {
  text-decoration: underline;
}
.chart-shelf button:disabled {
  opacity: 0.6;
  cursor: default;
}
.chart-shelf button[aria-current='true'] strong {
  font-weight: 700;
  text-decoration: underline;
}
.chart-shelf :deep(.media-artwork) {
  height: auto;
  aspect-ratio: 1;
  --artwork-radius: 10px;
  margin-bottom: 4px;
}
.chart-shelf strong,
.chart-shelf small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-control-size);
  font-weight: var(--font-weight-medium);
}
.chart-shelf small {
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
  font-weight: 400;
}
@container discovery (max-width:630px) {
  .chart-shelf {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@container media-app (max-height:460px) {
  .daily-feature {
    padding-block: 10px;
    --cover: 74px;
  }
  button.play-all {
    margin-top: 6px;
  }
  .daily-feature .group-link {
    font-size: var(--text-headline-size);
  }
}
</style>
