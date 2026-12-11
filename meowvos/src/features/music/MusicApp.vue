<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useMediaStore } from '@/features/media';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import { showToast } from '@/shared/composables/useToast';
import type { Translate } from '@/i18n';
import MusicSidebar from './components/MusicSidebar.vue';
import MusicTrackList from './components/MusicTrackList.vue';
import MusicQueueView from './components/MusicQueueView.vue';
import MusicLyricsView from './components/MusicLyricsView.vue';
import MusicPlayerBar from './components/MusicPlayerBar.vue';
import { useMusicStore } from './store';
import type { MusicSection, MusicTrack } from './types';

const props = defineProps<{ t: Translate }>();
const store = useMusicStore();
const media = useMediaStore();
const {
  recommend,
  radio,
  chart,
  chartLoading,
  chartError,
  search,
  lyrics,
  lyricsLoading,
  lyricsError,
  access,
  queue,
} = storeToRefs(store);
const { phase, positionMs, durationMs, seekable, canPrevious, canNext, volume, muted, errorCode } =
  storeToRefs(media);

const section = ref<MusicSection>('recommend');
const view = ref<'feed' | 'queue' | 'lyrics'>('feed');
const query = ref('');
let searchTimer: ReturnType<typeof setTimeout> | undefined;

const mediaItem = computed(() => (media.item?.source === 'music' ? media.item : null));
const currentId = computed(() => mediaItem.value?.id ?? null);
const tracks = computed<MusicTrack[]>(() => {
  if (search.value.query) return search.value.items;
  if (section.value === 'recommend') return recommend.value.items;
  if (section.value === 'radio') return radio.value.items;
  if (section.value === 'chart') return chart.value?.items ?? [];
  return queue.value.tracks;
});
const listLoading = computed(() => {
  if (search.value.query) return search.value.loading;
  if (section.value === 'chart') return chartLoading.value;
  return section.value === 'recommend' ? recommend.value.loading : radio.value.loading;
});
const listError = computed(() => {
  if (search.value.query) return search.value.error;
  if (section.value === 'chart') return chartError.value;
  return section.value === 'recommend' ? recommend.value.error : radio.value.error;
});
const listPartial = computed(() =>
  search.value.query
    ? search.value.partial
    : section.value === 'recommend'
      ? recommend.value.partial
      : section.value === 'radio'
        ? radio.value.partial
        : false,
);
const hasMore = computed(() => {
  if (search.value.query) return !!search.value.cursor;
  if (section.value === 'recommend') return !!recommend.value.cursor;
  if (section.value === 'radio') return !!radio.value.cursor;
  return false;
});
const heading = computed(() => {
  if (search.value.query) return props.t('music.search');
  if (view.value === 'queue') return props.t('music.queue');
  if (view.value === 'lyrics') return props.t('music.lyrics');
  if (section.value === 'recommend') return props.t('music.recommend');
  if (section.value === 'radio') return props.t('music.radio');
  if (section.value === 'chart') return props.t('music.chart');
  return props.t('music.queue');
});
const emptyLabel = computed(() =>
  search.value.query ? props.t('music.searchEmpty') : props.t('music.empty'),
);

watch(errorCode, (code) => {
  if (!code || media.item?.source !== 'music') return;
  const key = `music.error.${code}`;
  const message = props.t(key);
  showToast(message === key ? props.t('music.error.playback_failed') : message, {
    kind: 'error',
    key: `music-${code}`,
  });
});

watch(query, (value) => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    void store.runSearch(value);
    if (value.trim()) view.value = 'feed';
  }, 300);
});

watch(section, (value) => {
  view.value = 'feed';
  if (value === 'recommend') void store.loadFeed('recommend');
  else if (value === 'radio') void store.loadFeed('radio');
  else if (value === 'chart' && !chart.value) void store.loadChart();
});

function selectSection(next: MusicSection) {
  section.value = next;
  query.value = '';
}

function playTrack(track: MusicTrack) {
  const context = tracks.value;
  void store.playTrack(track, context);
}

function playAll() {
  void store.playAll(tracks.value);
}

function loadMore() {
  if (search.value.query) void store.loadMoreSearch();
  else if (section.value === 'recommend' || section.value === 'radio')
    void store.loadMore(section.value);
}

function retry() {
  if (search.value.query) void store.runSearch(search.value.query);
  else if (section.value === 'chart') void store.loadChart();
  else if (section.value === 'recommend' || section.value === 'radio')
    void store.loadFeed(section.value);
}

function playQueueIndex(index: number) {
  const track = queue.value.tracks[index];
  if (track) void store.playTrack(track);
}

function togglePlay() {
  store.togglePlay();
}

onMounted(() => {
  void store.loadFeed('recommend');
  void store.refreshAccess();
});

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
});
</script>

<template>
  <div class="music-app">
    <MusicSidebar
      :active="search.query ? 'search' : section"
      :access="access"
      :t="t"
      @select="selectSection"
    />

    <section class="music-main">
      <header class="music-toolbar">
        <span class="music-heading">
          {{ heading }}
          <small v-if="listLoading">{{ t('music.loading') }}</small>
        </span>
        <DesktopSearch
          v-model="query"
          :label="t('music.search')"
          :clear-label="t('common.clearSearch')"
        />
      </header>

      <div class="music-body">
        <MusicQueueView
          v-if="view === 'queue'"
          :tracks="queue.tracks"
          :current-id="currentId"
          :t="t"
          @play="playQueueIndex"
          @remove="store.removeAt"
          @clear="store.clearQueue"
        />
        <MusicLyricsView
          v-else-if="view === 'lyrics'"
          :lyrics="lyrics"
          :loading="lyricsLoading"
          :error="lyricsError"
          :position-ms="positionMs"
          :t="t"
        />
        <template v-else>
          <p v-if="section === 'chart' && chart" class="music-chart-meta">
            {{ chart.chart }}
            <small v-if="chart.period">{{
              t('music.chart.period', { period: chart.period })
            }}</small>
          </p>
          <MusicTrackList
            :tracks="tracks"
            :current-id="currentId"
            :phase="phase"
            :loading="listLoading"
            :error="listError"
            :partial="listPartial"
            :has-more="hasMore"
            :empty-label="emptyLabel"
            :t="t"
            @play="playTrack"
            @play-all="playAll"
            @more="loadMore"
            @retry="retry"
          />
        </template>
      </div>
    </section>

    <MusicPlayerBar
      class="music-player-bar"
      :item="mediaItem"
      :phase="phase"
      :position-ms="positionMs"
      :duration-ms="durationMs"
      :seekable="seekable"
      :can-previous="canPrevious"
      :can-next="canNext"
      :volume="volume"
      :muted="muted"
      :repeat="queue.repeat"
      :shuffle="queue.shuffle"
      :view="view"
      :t="t"
      @toggle="togglePlay"
      @previous="media.previous()"
      @next="media.next()"
      @seek="media.seek($event)"
      @update:volume="media.setVolume($event)"
      @toggle-mute="media.toggleMute()"
      @cycle-repeat="store.cycleRepeat()"
      @toggle-shuffle="store.toggleShuffle()"
      @view="view = $event"
    />
  </div>
</template>

<style scoped>
.music-app {
  display: grid;
  grid-template-columns: 190px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--surface);
  color: var(--text);
}

.music-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.music-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 18px;
  border-bottom: 1px solid var(--meowv-os-divider);
}

.music-heading {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
}

.music-heading small {
  color: var(--text-subtle);
  font-size: 11px;
  font-weight: 400;
}

.music-toolbar :deep(.desktop-search) {
  width: min(260px, 46%);
}

.music-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-top: 10px;
}

.music-chart-meta {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  padding: 2px 24px 8px;
  color: var(--text-secondary);
  font-size: 12px;
}

.music-chart-meta small {
  color: var(--text-subtle);
}

.music-player-bar {
  grid-column: 1 / -1;
}

@media (max-width: 640px) {
  .music-app {
    grid-template-columns: minmax(0, 1fr);
  }

  .music-toolbar :deep(.desktop-search) {
    width: min(220px, 55%);
  }
}
</style>
