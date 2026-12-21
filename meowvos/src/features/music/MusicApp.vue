<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import {
  MediaAppLayout,
  mediaSidebarState,
  mediaSidebarViewCommand,
  useMediaSource,
  useMediaStore,
} from '@/features/media';
import { useWindowCommands } from '@/shared/windows/commands';
import { isPopupEscape } from '@/shared/windows/popupFocus';
import { useAuthStore } from '@/features/account';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { showToast } from '@/shared/composables/useToast';
import type { Translate } from '@/i18n';
import MusicSidebar from './components/MusicSidebar.vue';
import MusicDiscovery from './components/MusicDiscovery.vue';
import MusicTrackList from './components/MusicTrackList.vue';
import MusicQueueView from './components/MusicQueueView.vue';
import MusicLyricsView from './components/MusicLyricsView.vue';
import MusicPlayerBar from './components/MusicPlayerBar.vue';
import { useMusicStore } from './store';
import { isTrackSelectable, type MusicSection, type MusicTrack } from './types';

const props = defineProps<{ t: Translate; isForeground?: () => boolean }>();
const store = useMusicStore();
const media = useMediaStore();
const source = useMediaSource('music');
const auth = useAuthStore();
const sidebar = mediaSidebarState('music');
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
  queue,
} = storeToRefs(store);
const { phase, durationMs, seekable, canPrevious, canNext, navigationPending } = source;
const { volume, muted } = storeToRefs(media);

const section = ref<Exclude<MusicSection, 'queue'>>('recommend');
const daily = computed(() => section.value === 'recommend' || section.value === 'daily');
const view = ref<'feed' | 'queue' | 'lyrics'>('feed');
const query = ref(search.value.query);
function dismissSearch(event: KeyboardEvent) {
  if (!query.value || !isPopupEscape(event) || !(props.isForeground?.() ?? true)) return;
  event.preventDefault();
  event.stopPropagation();
  query.value = '';
}
function setView(next: typeof view.value) {
  view.value = next;
}
function toggleView(next: 'queue' | 'lyrics') {
  setView(view.value === next ? 'feed' : next);
}
useWindowCommands(
  () => [
    mediaSidebarViewCommand('music', props.t),
    {
      id: 'view.playback-queue',
      section: 'view',
      label: props.t('music.queue'),
      icon: 'playlist',
      checked: view.value === 'queue',
      invoke: () => toggleView('queue'),
    },
    {
      id: 'view.lyrics',
      section: 'view',
      label: props.t('music.lyrics'),
      icon: 'lyrics',
      checked: view.value === 'lyrics',
      invoke: () => toggleView('lyrics'),
    },
  ],
  () =>
    JSON.stringify([
      auth.sessionGeneration,
      section.value,
      view.value,
      source.displayItem.value?.id,
    ]),
);
const body = ref<HTMLElement>();
const scrollPositions = new Map<string, number>();
let searchTimer: ReturnType<typeof setTimeout> | undefined;

const mediaItem = source.displayItem;
const currentId = computed(() => source.item.value?.id ?? null);
const tracks = computed<MusicTrack[]>(() => {
  if (search.value.query) return search.value.items;
  if (daily.value) return recommend.value.items;
  if (section.value === 'radio') return radio.value.items;
  if (section.value === 'chart') return chart.value?.items ?? [];
  return queue.value.tracks;
});
const listLoading = computed(() => {
  if (search.value.query) return search.value.loading;
  if (section.value === 'chart') return chartLoading.value;
  return daily.value ? recommend.value.loading : radio.value.loading;
});
const listError = computed(() => {
  if (search.value.query) return search.value.error;
  if (section.value === 'chart') return chartError.value;
  return daily.value ? recommend.value.error : radio.value.error;
});
const hasMore = computed(() => {
  if (search.value.query) return !!search.value.cursor;
  if (daily.value) return !!recommend.value.cursor;
  if (section.value === 'radio') return !!radio.value.cursor;
  return false;
});
const heading = computed(() => {
  if (view.value === 'queue') return props.t('music.queue');
  if (view.value === 'lyrics') return props.t('music.lyrics');
  if (search.value.query) return props.t('music.search');
  if (section.value === 'daily') return props.t('music.daily');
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
  } else if ((section.value === 'radio' || section.value === 'recommend') && !store.radio.loaded)
    void store.loadFeed('radio');
}
function selectSection(next: MusicSection) {
  sidebar.closeDrawer();
  if (next === 'queue') {
    setView('queue');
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
  else void store.loadMore(daily.value ? 'recommend' : 'radio');
}

function retry() {
  if (search.value.query) void store.runSearch(search.value.query);
  else if (section.value === 'chart') void store.loadChart();
  else void store.loadFeed(daily.value ? 'recommend' : 'radio');
}

function playQueueIndex(index: number) {
  const track = queue.value.tracks[index];
  if (track) void store.playTrack(track);
}

function togglePlay() {
  const playable = tracks.value.some(isTrackSelectable);
  if (source.phase.value === 'idle' && !queue.value.current && playable) {
    void store.playAll(tracks.value);
  } else void source.toggleSource();
}

watch(
  () => store.dailyRequested,
  (requested) => {
    if (!requested) return;
    store.dailyRequested = false;
    selectSection('daily');
  },
  { immediate: true },
);
let releaseDaily: (() => void) | undefined;
onMounted(() => {
  releaseDaily = store.observeDaily();
  ensureFeed();
  void store.refreshAccess();
});

onBeforeUnmount(() => {
  releaseDaily?.();
  if (searchTimer) {
    clearTimeout(searchTimer);
    store.clearSearch();
  }
});
</script>

<template>
  <MediaAppLayout
    app="music"
    :is-foreground="isForeground"
    :loading="listLoading"
    :artwork="mediaItem?.artwork"
    :media-id="mediaItem?.id"
    :t="t"
  >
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
        @keydown="dismissSearch"
      />
    </template>
    <div
      ref="body"
      v-reveal-scrollbar
      class="music-body desktop-app-scroll"
      :class="{ 'is-lyrics': view === 'lyrics' }"
    >
      <MusicQueueView
        v-if="view === 'queue'"
        :queue="queue"
        :current-id="currentId"
        :t="t"
        @play="playQueueIndex"
        @remove="store.removeAt"
        @clear="clearQueue"
        :phase="phase"
        @browse="setView('feed')"
      />
      <MusicLyricsView
        v-else-if="view === 'lyrics'"
        :item="mediaItem"
        :lyrics="lyrics"
        :loading="lyricsLoading"
        :error="lyricsError"
        :t="t"
        @retry="currentId && store.loadLyrics(currentId)"
      />
      <MusicDiscovery
        v-else-if="section === 'recommend' && !search.query"
        :t="t"
        @select="selectSection"
      />
      <template v-else>
        <MusicTrackList
          :tracks="tracks"
          :daily="
            section === 'daily' && !search.query ? (store.dailyTrack ?? tracks[0]) : undefined
          "
          :chart="section === 'chart' && !search.query"
          :search-results="!!search.query"
          :current-id="currentId"
          :phase="phase"
          :loading="listLoading"
          :error="listError"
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
        @repeat="store.setRepeat"
        @toggle-shuffle="store.toggleShuffle()"
        @view="setView"
    /></template>
  </MediaAppLayout>
</template>

<style scoped>
.music-heading {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: clamp(17px, 2.35cqw, 22px);
  font-weight: 600;
}

.music-heading small {
  color: var(--text-subtle);
  font-size: var(--text-micro-size);
  font-weight: 400;
}

.music-search {
  width: min(260px, 46%);
}

.music-body {
  height: 100%;
  min-height: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding-top: 4px;
}

.music-body.is-lyrics {
  overflow: hidden;
  padding: 0 16px 16px;
}

@container media-app (max-width: 720px) {
  .music-search {
    width: min(220px, 55%);
  }
}
@container media-app (max-width:480px) {
  .music-heading {
    font-size: var(--text-headline-size);
  }
  .music-heading small {
    display: none;
  }
  .music-search {
    width: 48%;
  }
}
</style>
