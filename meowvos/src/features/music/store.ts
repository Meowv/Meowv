import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { useMediaStore } from '@/features/media';
import { useAuthStore } from '@/features/account';
import type { MediaItem } from '@/domain/media';
import { musicRepository } from './services/musicRepository';
import { parseLyrics } from './services/lyrics';
import { MusicQueue, type RepeatMode } from './queue';
import type { MusicAccessState, MusicChart, MusicLyrics, MusicPage, MusicTrack } from './types';

interface FeedState {
  day?: number;
  items: MusicTrack[];
  cursor: string | null;
  partial: boolean;
  loading: boolean;
  loaded: boolean;
  error?: string;
}
function feed(): FeedState {
  return { items: [], cursor: null, partial: false, loading: false, loaded: false };
}
function errorCodeOf(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string')
    return error.code;
  return 'source_unavailable';
}
function unique(tracks: readonly MusicTrack[]): MusicTrack[] {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    if (seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  });
}
function appendPage(state: FeedState, page: MusicPage, cursor: string): FeedState {
  const items = unique([...state.items, ...page.items]);
  return {
    ...state,
    items,
    cursor:
      page.nextCursor === cursor && items.length === state.items.length ? null : page.nextCursor,
    partial: state.partial || page.partial,
    loading: false,
    error: undefined,
  };
}

export const useMusicStore = defineStore('music', () => {
  const media = useMediaStore();
  const auth = useAuthStore();
  const queue = ref(new MusicQueue());
  const stopAfterCurrent = ref(false);
  const feeds = { recommend: ref<FeedState>(feed()), radio: ref<FeedState>(feed()) };
  const chart = ref<MusicChart | null>(null);
  const chartLoading = ref(false);
  const chartError = ref<string>();
  const search = ref<FeedState & { query: string }>({ ...feed(), query: '' });
  const lyrics = ref<MusicLyrics | null>(null);
  const lyricsLoading = ref(false);
  const lyricsError = ref<string>();
  const access = ref<MusicAccessState | null>(null);
  const providerIds = new Map<string, string>();
  const lyricsCache = new Map<string, MusicLyrics>();
  const controllers = new Map<string, AbortController>();
  const feedLoads = new Map<'recommend' | 'radio', Promise<void>>();
  let searchSequence = 0;
  let lyricsSequence = 0;

  const ownsSession = computed(() => media.item?.source === 'music');
  const isPlaying = computed(() => ownsSession.value && media.phase === 'playing');
  const currentTrack = computed(() =>
    ownsSession.value && media.item ? findTrack(media.item.id) : null,
  );

  // 与后端 MusicDailyFeeds 的上海自然日一致。多个窗口和卡片共用一次刷新。
  const dayMs = 86_400_000;
  const businessTime = () => Date.now() + 8 * 3_600_000;
  const day = () => Math.floor(businessTime() / dayMs);
  const dailyRequested = ref(false);
  const dailyQueueDay = ref<number>();
  let consumers = 0;
  let rollover: ReturnType<typeof setTimeout> | undefined;
  const dailyActive = computed(
    () =>
      ownsSession.value &&
      dailyQueueDay.value !== undefined &&
      dailyQueueDay.value === feeds.recommend.value.day &&
      queue.value.current?.id === media.item?.id,
  );
  const dailyTrack = computed(() => {
    if (dailyActive.value) return queue.value.current;
    const feed = feeds.recommend.value;
    const bookmark = media.dailyBookmark;
    const last =
      bookmark && bookmark.day === feed.day
        ? feed.items.find((track) => track.id === bookmark.id && playableTrack(track))
        : undefined;
    return last ?? feed.items.find(playableTrack);
  });

  function playableTrack(track: MusicTrack) {
    return !!track.id && !!track.title.trim() && track.availability !== 'unavailable';
  }
  function ensureDaily() {
    const state = feeds.recommend.value;
    if (state.loaded && state.day === day()) return;
    if (state.day !== undefined && state.day !== day()) {
      cancelRequest('recommend-more');
      feeds.recommend.value = feed();
    }
    return loadFeed('recommend');
  }
  function scheduleRefresh() {
    rollover = setTimeout(
      () => {
        void ensureDaily();
        scheduleRefresh();
      },
      dayMs - (businessTime() % dayMs) + 100,
    );
  }
  function observeDaily() {
    if (++consumers === 1) scheduleRefresh();
    void ensureDaily();
    return () => {
      if (--consumers === 0) clearTimeout(rollover);
    };
  }
  async function toggleDaily() {
    if (dailyActive.value && feeds.recommend.value.day === day()) return media.toggle();
    if (!dailyTrack.value || feeds.recommend.value.day !== day()) {
      await loadFeed('recommend');
      return;
    }
    await playAll(feeds.recommend.value.items, dailyTrack.value.id);
  }

  function findTrack(id: string): MusicTrack | null {
    return (
      [
        queue.value.tracks,
        feeds.recommend.value.items,
        feeds.radio.value.items,
        search.value.items,
        chart.value?.items ?? [],
      ]
        .flat()
        .find((track) => track.id === id) ?? null
    );
  }
  function toItem(track: MusicTrack): MediaItem {
    return {
      source: 'music',
      id: track.id,
      title: track.title,
      subtitle: track.artists.join(' / ') || undefined,
      artwork: track.coverUrl ?? undefined,
      live: false,
      durationMs: track.durationMs,
    };
  }
  function cancelRequest(key: string) {
    controllers.get(key)?.abort();
    controllers.delete(key);
  }
  function request(key: string) {
    cancelRequest(key);
    const controller = new AbortController();
    controllers.set(key, controller);
    const account = auth.sessionGeneration;
    return {
      signal: controller.signal,
      valid: () =>
        !controller.signal.aborted &&
        account === auth.sessionGeneration &&
        controllers.get(key) === controller,
      done: () => {
        if (controllers.get(key) === controller) controllers.delete(key);
      },
    };
  }
  function loadFeed(kind: 'recommend' | 'radio', signal?: AbortSignal) {
    if (signal?.aborted) return Promise.resolve();
    const pending = feedLoads.get(kind);
    if (pending) return pending;
    if (feeds[kind].value.loading) return Promise.resolve();
    const requestedDay = day();
    const task = fetchFeed(kind, requestedDay).finally(() => {
      if (feedLoads.get(kind) !== task) return;
      feedLoads.delete(kind);
      if (kind === 'recommend' && consumers && requestedDay !== day()) void ensureDaily();
    });
    feedLoads.set(kind, task);
    if (signal) {
      const cancel = () => {
        if (feedLoads.get(kind) !== task || (kind === 'recommend' && consumers)) return;
        feedLoads.delete(kind);
        cancelRequest(kind);
        feeds[kind].value = { ...feeds[kind].value, loading: false };
      };
      signal.addEventListener('abort', cancel, { once: true });
      void task.finally(() => signal.removeEventListener('abort', cancel));
    }
    return task;
  }
  async function fetchFeed(kind: 'recommend' | 'radio', requestedDay: number) {
    const state = feeds[kind];
    cancelRequest(`${kind}-more`);
    const job = request(kind);
    state.value = { ...state.value, loading: true, error: undefined };
    try {
      const page =
        kind === 'recommend'
          ? await musicRepository.recommendations(job.signal)
          : await musicRepository.radio(job.signal);
      if (job.valid())
        state.value = {
          items: unique(page.items),
          day: requestedDay,
          cursor: page.nextCursor,
          partial: page.partial,
          loaded: true,
          loading: false,
        };
    } catch (error) {
      if (job.valid()) state.value = { ...state.value, error: errorCodeOf(error) };
    } finally {
      if (job.valid() && state.value.loading) state.value = { ...state.value, loading: false };
      job.done();
    }
  }
  async function loadMore(kind: 'recommend' | 'radio') {
    const state = feeds[kind];
    const cursor = state.value.cursor;
    if (state.value.loading || !cursor) return;
    const job = request(`${kind}-more`);
    state.value = { ...state.value, loading: true, error: undefined };
    try {
      const page = await musicRepository.candidates(cursor, job.signal);
      if (job.valid() && state.value.cursor === cursor)
        state.value = appendPage(state.value, page, cursor);
    } catch (error) {
      if (job.valid()) state.value = { ...state.value, loading: false, error: errorCodeOf(error) };
    } finally {
      job.done();
    }
  }
  async function loadChart() {
    if (chartLoading.value) return;
    const job = request('chart');
    chartLoading.value = true;
    chartError.value = undefined;
    try {
      const result = await musicRepository.chart(job.signal);
      if (job.valid()) chart.value = result;
    } catch (error) {
      if (job.valid()) chartError.value = errorCodeOf(error);
    } finally {
      if (job.valid()) chartLoading.value = false;
      job.done();
    }
  }
  function prepareSearch(query: string) {
    ++searchSequence;
    cancelRequest('search');
    cancelRequest('search-more');
    search.value = { ...feed(), query: query.trim(), loading: !!query.trim() };
  }
  function clearSearch() {
    prepareSearch('');
  }
  async function runSearch(query: string) {
    prepareSearch(query);
    const text = search.value.query;
    if (!text) return;
    const sequence = searchSequence;
    const job = request('search');
    const valid = () => job.valid() && sequence === searchSequence && search.value.query === text;
    try {
      const page = await musicRepository.search(text, null, job.signal);
      if (valid())
        search.value = {
          items: unique(page.items),
          cursor: page.nextCursor,
          partial: page.partial,
          loaded: true,
          loading: false,
          query: text,
        };
    } catch (error) {
      if (valid()) search.value = { ...search.value, loading: false, error: errorCodeOf(error) };
    } finally {
      job.done();
    }
  }
  async function loadMoreSearch() {
    const { query, cursor } = search.value;
    if (search.value.loading || !cursor || !query) return;
    const sequence = searchSequence;
    const job = request('search-more');
    const valid = () =>
      job.valid() &&
      sequence === searchSequence &&
      search.value.query === query &&
      search.value.cursor === cursor;
    search.value = { ...search.value, loading: true, error: undefined };
    try {
      const page = await musicRepository.search(query, cursor, job.signal);
      if (valid()) search.value = { ...appendPage(search.value, page, cursor), query };
    } catch (error) {
      if (valid()) search.value = { ...search.value, loading: false, error: errorCodeOf(error) };
    } finally {
      job.done();
    }
  }
  async function playTrack(track: MusicTrack, context?: readonly MusicTrack[]) {
    if (track.availability === 'unavailable') return;
    if (media.item?.source === 'music' && media.item.id === track.id) {
      await media.toggle();
      return;
    }
    stopAfterCurrent.value = false;
    if (context?.length) {
      dailyQueueDay.value =
        context === feeds.recommend.value.items ? feeds.recommend.value.day : undefined;
      queue.value.load(
        context.filter((entry) => entry.availability !== 'unavailable'),
        track.id,
      );
    } else if (!queue.value.tracks.some((entry) => entry.id === track.id))
      queue.value.append([track]);
    await media.play(toItem(track));
  }
  async function playAll(tracks: readonly MusicTrack[], startId?: string) {
    const playable = tracks.filter(playableTrack);
    if (!playable.length) return;
    stopAfterCurrent.value = false;
    dailyQueueDay.value =
      tracks === feeds.recommend.value.items ? feeds.recommend.value.day : undefined;
    queue.value.load(playable, startId);
    if (queue.value.current) await media.play(toItem(queue.value.current));
  }
  function togglePlay() {
    if (ownsSession.value) {
      void media.toggle();
      return;
    }
    const track = queue.value.current;
    if (track) {
      stopAfterCurrent.value = false;
      void media.play(toItem(track));
    }
  }
  function setRepeat(mode: RepeatMode) {
    queue.value.repeat = mode;
  }
  function cycleRepeat() {
    const modes: RepeatMode[] = ['off', 'all', 'one'];
    setRepeat(modes[(modes.indexOf(queue.value.repeat) + 1) % modes.length]!);
  }
  function toggleShuffle() {
    queue.value.shuffle = !queue.value.shuffle;
  }
  function removeAt(index: number) {
    const track = queue.value.tracks[index];
    if (ownsSession.value && track?.id === media.item?.id) return;
    queue.value.removeAt(index);
  }
  function clearQueue() {
    const tracks = queue.value.tracks.slice();
    const index = queue.value.index;
    const stopped = stopAfterCurrent.value;
    const account = auth.sessionGeneration;
    const item = media.item;
    const current = currentTrack.value;
    if (current) {
      queue.value.load([current], current.id);
      stopAfterCurrent.value = true;
    } else queue.value.clear();
    return () => {
      if (account !== auth.sessionGeneration || media.item !== item) return;
      queue.value.load(tracks, tracks[index]?.id);
      stopAfterCurrent.value = stopped;
    };
  }
  function cancelLyrics() {
    ++lyricsSequence;
    cancelRequest('lyrics');
    lyrics.value = null;
    lyricsLoading.value = false;
    lyricsError.value = undefined;
  }
  async function loadLyrics(trackId: string) {
    cancelLyrics();
    const sequence = lyricsSequence;
    const providerId = providerIds.get(trackId) ?? null;
    const key = `${trackId}:${providerId ?? ''}`;
    const cached = lyricsCache.get(key);
    if (cached) {
      lyrics.value = cached;
      return;
    }
    const job = request('lyrics');
    const valid = () =>
      job.valid() &&
      sequence === lyricsSequence &&
      media.item?.source === 'music' &&
      media.item.id === trackId;
    lyricsLoading.value = true;
    try {
      const payload = await musicRepository.lyrics(trackId, providerId, job.signal);
      if (!valid()) return;
      const parsed = parseLyrics(trackId, payload.providerId, payload.lrc);
      lyricsCache.set(key, parsed);
      if (lyricsCache.size > 80) lyricsCache.delete(lyricsCache.keys().next().value!);
      lyrics.value = parsed;
    } catch (error) {
      if (valid()) lyricsError.value = errorCodeOf(error);
    } finally {
      if (valid()) lyricsLoading.value = false;
      job.done();
    }
  }
  async function refreshAccess() {
    const job = request('access');
    try {
      const result = await musicRepository.access(job.signal);
      if (job.valid()) access.value = result;
    } catch {
      if (job.valid()) access.value = null;
    } finally {
      job.done();
    }
  }
  watch(
    () => media.item,
    (item) => {
      cancelLyrics();
      if (item?.source === 'music') lyricsLoading.value = true;
    },
    { flush: 'sync' },
  );
  watch(
    () => media.phase,
    (phase) => {
      if (
        ownsSession.value &&
        (phase === 'error' || phase === 'paused') &&
        !controllers.has('lyrics')
      )
        lyricsLoading.value = false;
    },
  );
  watch(
    () => auth.sessionGeneration,
    () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
      feedLoads.clear();
      media.clearStart('music');
      ++searchSequence;
      cancelLyrics();
      if (ownsSession.value) media.stop();
      queue.value.clear();
      stopAfterCurrent.value = false;
      feeds.recommend.value = feed();
      feeds.radio.value = feed();
      dailyQueueDay.value = undefined;
      if (consumers) void ensureDaily();
      chart.value = null;
      chartLoading.value = false;
      chartError.value = undefined;
      search.value = { ...feed(), query: '' };
      providerIds.clear();
      lyricsCache.clear();
      access.value = null;
      void refreshAccess();
    },
    { flush: 'sync' },
  );

  media.registerAdapter('music', {
    async prepareStart(signal, remembered) {
      const account = auth.sessionGeneration;
      const current = queue.value.current;
      if (current && current.availability !== 'unavailable') {
        stopAfterCurrent.value = false;
        return toItem(current);
      }
      if (
        feeds.recommend.value.day !== day() ||
        !feeds.recommend.value.loaded ||
        !feeds.recommend.value.items.some(playableTrack)
      )
        await loadFeed('recommend', signal);
      if (signal.aborted || account !== auth.sessionGeneration) return null;
      const playable = feeds.recommend.value.items.filter(playableTrack);
      let restored = remembered && playable.find((track) => track.id === remembered.id);
      if (remembered && !restored) {
        // 搜索只取目录元数据；实际授权和播放地址仍由 resolve 处理。
        const query = [remembered.title, remembered.subtitle?.split(' / ')[0]]
          .filter(Boolean)
          .join(' ');
        const page = await musicRepository.search(query, null, signal).catch(() => null);
        if (signal.aborted || account !== auth.sessionGeneration) return null;
        restored = page?.items.find((track) => track.id === remembered.id && playableTrack(track));
        if (restored) playable.unshift(restored);
      }
      if (feeds.recommend.value.error && !playable.length)
        throw Object.assign(new Error('recommendations'), { code: feeds.recommend.value.error });
      if (!playable.length) return null;
      stopAfterCurrent.value = false;
      dailyQueueDay.value =
        restored &&
        (!feeds.recommend.value.items.includes(restored) ||
          (media.dailyBookmark &&
            (media.dailyBookmark.day !== day() || media.dailyBookmark.id !== restored.id)))
          ? undefined
          : feeds.recommend.value.day;
      queue.value.load(playable, restored?.id);
      return queue.value.current ? toItem(queue.value.current) : null;
    },
    capabilities: () => ({
      canPrevious: !stopAfterCurrent.value && queue.value.hasPrevious,
      canNext: !stopAfterCurrent.value && queue.value.hasNext,
    }),
    onSelected: (item) => {
      queue.value.select(item.id);
      if (dailyQueueDay.value !== undefined && dailyQueueDay.value === day())
        media.rememberDaily(dailyQueueDay.value, item.id);
    },
    resolve: async (item, signal) => {
      const account = auth.sessionGeneration;
      const resolved = await musicRepository.resolve(item.id, signal);
      if (signal.aborted || account !== auth.sessionGeneration)
        throw new DOMException('Aborted', 'AbortError');
      providerIds.set(item.id, resolved.providerId);
      if (providerIds.size > 100) providerIds.delete(providerIds.keys().next().value!);
      if (media.item?.source === 'music' && media.item.id === item.id) void loadLyrics(item.id);
      return resolved;
    },
    next: async () => {
      const track = !stopAfterCurrent.value && queue.value.peekNext('manual');
      return track ? toItem(track) : null;
    },
    previous: async () => {
      const track = !stopAfterCurrent.value && queue.value.peekPrevious();
      return track ? toItem(track) : null;
    },
    onEnded: () => {
      const track = !stopAfterCurrent.value && queue.value.peekNext('ended');
      return track ? toItem(track) : null;
    },
  });
  return {
    queue,
    stopAfterCurrent,
    recommend: feeds.recommend,
    radio: feeds.radio,
    chart,
    chartLoading,
    chartError,
    search,
    lyrics,
    lyricsLoading,
    lyricsError,
    dailyActive,
    dailyTrack,
    dailyRequested,
    observeDaily,
    toggleDaily,
    access,
    currentTrack,
    ownsSession,
    isPlaying,
    loadFeed,
    loadMore,
    loadChart,
    prepareSearch,
    clearSearch,
    runSearch,
    loadMoreSearch,
    playTrack,
    playAll,
    togglePlay,
    setRepeat,
    cycleRepeat,
    toggleShuffle,
    removeAt,
    clearQueue,
    loadLyrics,
    refreshAccess,
  };
});
