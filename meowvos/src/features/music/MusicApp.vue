<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { MediaAppLayout, useMediaSource, useMediaStore } from '@/features/media';
import { useAuthStore } from '@/features/account';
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

const props = defineProps<{ t: Translate; lyricsRequest?: string }>();
const store = useMusicStore();
const media = useMediaStore();
const source = useMediaSource('music');
const auth = useAuthStore();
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
const { phase, positionMs, durationMs, seekable, canPrevious, canNext, navigationPending } = source;
const { volume, muted } = storeToRefs(media);

const section = ref<Exclude<MusicSection, 'queue'>>('recommend');
const view = ref<'feed' | 'queue' | 'lyrics'>('feed');
watch(
  () => props.lyricsRequest,
  (request) => {
    if (request) view.value = 'lyrics';
  },
  { immediate: true },
);
const query = ref(search.value.query);
const body = ref<HTMLElement>();
const scrollPositions = new Map<string, number>();
let searchTimer: ReturnType<typeof setTimeout> | undefined;

const mediaItem = source.item;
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
  if (view.value === 'queue') return props.t('music.queue');
  if (view.value === 'lyrics') return props.t('music.lyrics');
  if (search.value.query) return props.t('music.search');
  if (section.value === 'recommend') return props.t('music.recommend');
  if (section.value === 'radio') return props.t('music.radio');
  if (section.value === 'chart') return props.t('music.chart');
  return props.t('music.queue');
});
const emptyLabel = computed(() =>
  search.value.query ? props.t('music.searchEmpty') : props.t('music.empty'),
);

watch(
  query,
  (value) => {
    clearTimeout(searchTimer);
    searchTimer = undefined;
    if (!value.trim()) {
      store.clearSearch();
      return;
    }
    view.value = 'feed';
    store.prepareSearch(value);
    searchTimer = setTimeout(() => {
      searchTimer = undefined;
      void store.runSearch(value);
    }, 300);
  },
  { flush: 'sync' },
);
function ensureFeed() {
  if (section.value === 'chart') {
    if (!chart.value) void store.loadChart();
  } else if (!store[section.value].loaded) void store.loadFeed(section.value);
}
function selectSection(next: MusicSection) {
  if (next === 'queue') {
    view.value = 'queue';
    return;
  }
  clearTimeout(searchTimer);
  searchTimer = undefined;
  query.value = '';
  store.clearSearch();
  section.value = next;
  view.value = 'feed';
  ensureFeed();
}
watch(
  () => auth.sessionGeneration,
  () => {
    clearTimeout(searchTimer);
    searchTimer = undefined;
    query.value = '';
    scrollPositions.clear();
    ensureFeed();
  },
);
const bodyKey = computed(() => `${view.value}:${section.value}:${search.value.query}`);
watch(bodyKey, async (key, old) => {
  if (old && body.value) scrollPositions.set(old, body.value.scrollTop);
  if (scrollPositions.size > 30) scrollPositions.delete(scrollPositions.keys().next().value!);
  await nextTick();
  if (body.value) body.value.scrollTop = scrollPositions.get(key) ?? 0;
});
function clearQueue() {
  const undo = store.clearQueue();
  showToast(props.t('music.queueCleared'), {
    key: 'music-queue',
    action: { label: props.t('media.undo'), run: undo },
  });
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
  const playable = tracks.value.some((track) => track.availability !== 'unavailable');
  if (source.phase.value === 'idle' && !queue.value.current && playable) {
    void store.playAll(tracks.value);
  } else void source.toggleSource();
}

onMounted(() => {
  ensureFeed();
  void store.refreshAccess();
});

onBeforeUnmount(() => {
  if (searchTimer) {
    clearTimeout(searchTimer);
    store.clearSearch();
  }
});
</script>

<template>
  <MediaAppLayout :loading="listLoading">
    <template #sidebar
      ><MusicSidebar
        :active="
          view === 'queue'
            ? 'queue'
            : view === 'lyrics'
              ? 'lyrics'
              : search.query
                ? 'search'
                : section
        "
        :access="access"
        :t="t"
        @select="selectSection"
    /></template>
    <template #toolbar>
      <span class="music-heading">
        {{ heading }}
        <small v-if="view === 'feed' && listLoading">{{ t('music.loading') }}</small>
      </span>
      <DesktopSearch
        class="music-search"
        v-model="query"
        :label="t('music.search')"
        :clear-label="t('common.clearSearch')"
      />
    </template>
    <div ref="body" class="music-body" :class="{ 'is-lyrics': view === 'lyrics' }">
      <MusicQueueView
        v-if="view === 'queue'"
        :tracks="queue.tracks"
        :current-id="currentId"
        :t="t"
        @play="playQueueIndex"
        @remove="store.removeAt"
        @clear="clearQueue"
        :phase="phase"
        @browse="view = 'feed'"
      />
      <MusicLyricsView
        v-else-if="view === 'lyrics'"
        :lyrics="lyrics"
        :loading="lyricsLoading"
        :error="lyricsError"
        :position-ms="positionMs"
        :t="t"
        @retry="currentId && store.loadLyrics(currentId)"
      />
      <template v-else>
        <p v-if="section === 'chart' && chart && !search.query" class="music-chart-meta">
          {{ chart.chart }}
          <small v-if="chart.period">{{ t('music.chart.period', { period: chart.period }) }}</small>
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
    <template #player
      ><MusicPlayerBar
        class="music-player-bar"
        :navigation-pending="navigationPending"
        :item="mediaItem"
        :error-code="source.errorCode.value"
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
        @previous="source.previous()"
        @next="source.next()"
        @seek="source.seek($event)"
        @update:volume="media.setVolume($event)"
        @toggle-mute="media.toggleMute()"
        @cycle-repeat="store.cycleRepeat()"
        @toggle-shuffle="store.toggleShuffle()"
        @view="view = $event"
    /></template>
  </MediaAppLayout>
</template>

<style scoped>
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

.music-search {
  width: min(260px, 46%);
}

.music-body {
  height: 100%;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding-top: 10px;
}

.music-body.is-lyrics {
  overflow: hidden;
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

@container media-app (max-width: 720px) {
  .music-search {
    width: min(220px, 55%);
  }
}
</style>
