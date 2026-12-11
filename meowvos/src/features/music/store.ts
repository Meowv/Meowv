import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { useMediaStore } from '@/features/media';
import { useAuthStore } from '@/features/account';
import type { MediaItem } from '@/domain/media';
import { musicRepository } from './services/musicRepository';
import { parseLyrics } from './services/lyrics';
import { MusicQueue, type RepeatMode } from './queue';
import type {
  MusicAccessState,
  MusicChart,
  MusicFeedKind,
  MusicLyrics,
  MusicPage,
  MusicTrack,
} from './types';

interface FeedState {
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
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return 'source_unavailable';
}

export const useMusicStore = defineStore('music', () => {
  const media = useMediaStore();
  const auth = useAuthStore();
  const queue = ref(new MusicQueue());
  const feeds = {
    recommend: ref<FeedState>(feed()),
    radio: ref<FeedState>(feed()),
  };
  const chart = ref<MusicChart | null>(null);
  const chartLoading = ref(false);
  const chartError = ref<string | undefined>();
  const search = ref<FeedState & { query: string }>({ ...feed(), query: '' });
  const lyrics = ref<MusicLyrics | null>(null);
  const lyricsLoading = ref(false);
  const lyricsError = ref<string | undefined>();
  const access = ref<MusicAccessState | null>(null);
  const providerIds = new Map<string, string>();
  const lyricsCache = new Map<string, MusicLyrics>();
  const controllers = new Map<string, AbortController>();
  let searchSequence = 0;
  let lyricsSequence = 0;

  const currentTrack = computed<MusicTrack | null>(() => {
    const item = media.item;
    if (!item || item.source !== 'music') return null;
    return findTrack(item.id);
  });

  const playing = computed(() => media.item?.source === 'music');

  function findTrack(id: string): MusicTrack | null {
    return (
      queue.value.tracks.find((track) => track.id === id) ??
      feeds.recommend.value.items.find((track) => track.id === id) ??
      feeds.radio.value.items.find((track) => track.id === id) ??
      search.value.items.find((track) => track.id === id) ??
      chart.value?.items.find((track) => track.id === id) ??
      null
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
    };
  }

  function cancel(key: string): AbortController {
    controllers.get(key)?.abort();
    const controller = new AbortController();
    controllers.set(key, controller);
    return controller;
  }

  async function loadFeed(kind: Exclude<MusicFeedKind, 'search' | 'chart'>): Promise<void> {
    const state = feeds[kind];
    if (state.value.loading) return;
    const controller = cancel(kind);
    state.value = { ...state.value, loading: true, error: undefined };
    try {
      const page: MusicPage =
        kind === 'recommend'
          ? await musicRepository.recommendations(controller.signal)
          : await musicRepository.radio(controller.signal);
      if (controller.signal.aborted) return;
      state.value = {
        items: page.items,
        cursor: page.nextCursor,
        partial: page.partial,
        loading: false,
        loaded: true,
      };
    } catch (error) {
      if (controller.signal.aborted) return;
      state.value = { ...state.value, loading: false, error: errorCodeOf(error) };
    }
  }

  async function loadMore(kind: Exclude<MusicFeedKind, 'search' | 'chart'>): Promise<void> {
    const state = feeds[kind];
    if (state.value.loading || !state.value.cursor) return;
    const controller = cancel(`${kind}-more`);
    state.value = { ...state.value, loading: true };
    try {
      const page = await musicRepository.candidates(state.value.cursor, controller.signal);
      if (controller.signal.aborted) return;
      const known = new Set(state.value.items.map((track) => track.id));
      state.value = {
        ...state.value,
        items: [...state.value.items, ...page.items.filter((track) => !known.has(track.id))],
        cursor: page.nextCursor,
        loading: false,
      };
    } catch (error) {
      if (controller.signal.aborted) return;
      state.value = { ...state.value, loading: false, error: errorCodeOf(error) };
    }
  }

  async function loadChart(): Promise<void> {
    if (chartLoading.value) return;
    const controller = cancel('chart');
    chartLoading.value = true;
    chartError.value = undefined;
    try {
      const result = await musicRepository.chart(controller.signal);
      if (controller.signal.aborted) return;
      chart.value = result;
    } catch (error) {
      if (controller.signal.aborted) return;
      chartError.value = errorCodeOf(error);
    } finally {
      if (!controller.signal.aborted) chartLoading.value = false;
    }
  }

  async function runSearch(query: string): Promise<void> {
    const text = query.trim();
    searchSequence += 1;
    const sequence = searchSequence;
    if (!text) {
      search.value = { ...feed(), query: '' };
      return;
    }
    const controller = cancel('search');
    search.value = { ...search.value, query: text, loading: true, error: undefined };
    try {
      const page = await musicRepository.search(text, null, controller.signal);
      if (controller.signal.aborted || sequence !== searchSequence) return;
      search.value = {
        items: page.items,
        cursor: page.nextCursor,
        partial: page.partial,
        loading: false,
        loaded: true,
        query: text,
      };
    } catch (error) {
      if (controller.signal.aborted || sequence !== searchSequence) return;
      search.value = { ...search.value, loading: false, error: errorCodeOf(error) };
    }
  }

  async function loadMoreSearch(): Promise<void> {
    if (search.value.loading || !search.value.cursor) return;
    const controller = cancel('search-more');
    search.value = { ...search.value, loading: true };
    try {
      const page = await musicRepository.search(
        search.value.query,
        search.value.cursor,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const known = new Set(search.value.items.map((track) => track.id));
      search.value = {
        ...search.value,
        items: [...search.value.items, ...page.items.filter((track) => !known.has(track.id))],
        cursor: page.nextCursor,
        loading: false,
      };
    } catch (error) {
      if (controller.signal.aborted) return;
      search.value = { ...search.value, loading: false, error: errorCodeOf(error) };
    }
  }

  async function playTrack(track: MusicTrack, context?: readonly MusicTrack[]): Promise<void> {
    if (context?.length) {
      const same =
        queue.value.tracks.length === context.length &&
        queue.value.tracks.every((entry, index) => entry.id === context[index]?.id);
      if (!same) queue.value.load(context, track.id);
      else queue.value.playById(track.id);
    } else if (!queue.value.playById(track.id)) {
      queue.value.append([track]);
      queue.value.playById(track.id);
    }
    await media.play(toItem(track));
  }

  async function playAll(tracks: readonly MusicTrack[], startId?: string): Promise<void> {
    if (!tracks.length) return;
    queue.value.load(tracks, startId ?? tracks[0]!.id);
    const current = queue.value.current;
    if (current) await media.play(toItem(current));
  }

  function togglePlay(): void {
    if (media.item?.source !== 'music') {
      const track = queue.value.current;
      if (track) void media.play(toItem(track));
      return;
    }
    void media.toggle();
  }

  function setRepeat(mode: RepeatMode): void {
    queue.value.repeat = mode;
  }

  function cycleRepeat(): void {
    const order: RepeatMode[] = ['off', 'all', 'one'];
    const next = order[(order.indexOf(queue.value.repeat) + 1) % order.length]!;
    queue.value.repeat = next;
  }

  function toggleShuffle(): void {
    queue.value.shuffle = !queue.value.shuffle;
  }

  function removeAt(index: number): void {
    queue.value.removeAt(index);
  }

  function clearQueue(): void {
    queue.value.clear();
  }

  async function loadLyrics(trackId: string): Promise<void> {
    const providerId = providerIds.get(trackId) ?? null;
    const key = `${trackId}:${providerId ?? ''}`;
    const cached = lyricsCache.get(key);
    if (cached) {
      lyrics.value = cached;
      lyricsError.value = undefined;
      return;
    }
    const sequence = ++lyricsSequence;
    const controller = cancel('lyrics');
    lyrics.value = null;
    lyricsError.value = undefined;
    lyricsLoading.value = true;
    try {
      const payload = await musicRepository.lyrics(trackId, providerId, controller.signal);
      if (controller.signal.aborted || sequence !== lyricsSequence) return;
      const parsed = parseLyrics(trackId, payload.providerId, payload.lrc);
      lyricsCache.set(key, parsed);
      lyrics.value = parsed;
    } catch (error) {
      if (controller.signal.aborted || sequence !== lyricsSequence) return;
      lyricsError.value = errorCodeOf(error);
    } finally {
      if (sequence === lyricsSequence) lyricsLoading.value = false;
    }
  }

  async function refreshAccess(): Promise<void> {
    try {
      access.value = await musicRepository.access();
    } catch {
      // 展示状态读取失败不影响免费播放。
    }
  }

  watch(
    () => media.item,
    (item) => {
      if (item?.source === 'music') void loadLyrics(item.id);
      else {
        lyrics.value = null;
        lyricsError.value = undefined;
      }
    },
  );

  watch(
    () => auth.sessionGeneration,
    () => {
      // 账号变化时保守停止受限资源，并清空旧账号的队列、投影与歌词缓存。
      if (media.item?.source === 'music') media.stop();
      queue.value.clear();
      feeds.recommend.value = feed();
      feeds.radio.value = feed();
      chart.value = null;
      search.value = { ...feed(), query: '' };
      lyrics.value = null;
      providerIds.clear();
      lyricsCache.clear();
      access.value = null;
      void refreshAccess();
    },
  );

  media.registerAdapter('music', {
    resolve: async (item, signal) => {
      const resolved = await musicRepository.resolve(item.id, signal);
      providerIds.set(item.id, resolved.providerId);
      // 解析完成后来源才确定：若当前仍在播放该曲目，按真实 provider 重新取歌词。
      if (media.item?.id === item.id && media.item.source === 'music') void loadLyrics(item.id);
      return resolved;
    },
    next: async () => {
      const track = queue.value.next('manual');
      return track ? toItem(track) : null;
    },
    previous: async () => {
      const track = queue.value.previous();
      return track ? toItem(track) : null;
    },
    onEnded: () => {
      const track = queue.value.next('ended');
      return track ? toItem(track) : null;
    },
  });

  return {
    queue,
    recommend: feeds.recommend,
    radio: feeds.radio,
    chart,
    chartLoading,
    chartError,
    search,
    lyrics,
    lyricsLoading,
    lyricsError,
    access,
    currentTrack,
    playing,
    loadFeed,
    loadMore,
    loadChart,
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
