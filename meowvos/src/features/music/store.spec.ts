import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia, defineStore } from 'pinia';
import { ref } from 'vue';
import { useMediaStore, setMediaEngineFactory } from '@/features/media';
import { useAuthStore } from '@/features/account';
import { musicRepository } from './services/musicRepository';
import { useMusicStore } from './store';
import type { MusicPage, MusicTrack } from './types';
vi.mock('@/features/account', () => ({
  useAuthStore: defineStore('test-auth', () => ({ sessionGeneration: ref(0) })),
}));
vi.mock('./services/musicRepository', () => ({
  musicRepository: {
    recommendations: vi.fn(),
    candidates: vi.fn(),
    radio: vi.fn(),
    search: vi.fn(),
    chart: vi.fn(),
    lyrics: vi.fn(),
    resolve: vi.fn(),
    access: vi.fn(),
  },
}));
const track = (id: string): MusicTrack => ({
  id,
  title: id,
  artists: [],
  album: null,
  durationMs: null,
  coverUrl: null,
  isrc: null,
  availability: 'candidate',
});
const page = (ids: string[], nextCursor: string | null = null): MusicPage => ({
  items: ids.map(track),
  nextCursor,
  partial: false,
  warnings: [],
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

describe('music request and queue ownership', () => {
  let ended = () => {};
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.mocked(musicRepository.access).mockResolvedValue({ granted: false, available: false });
    vi.mocked(musicRepository.lyrics).mockResolvedValue({ lrc: null, providerId: null });
    vi.mocked(musicRepository.resolve).mockResolvedValue({
      url: 'https://media.test/music',
      seekable: true,
      providerId: 'p',
    });
    setMediaEngineFactory((events) => {
      let generation = 0;
      let hasSource = false;
      ended = () => events.onEnded(generation);
      return {
        element: null,
        get hasSource() {
          return hasSource;
        },
        load: (_, token) => {
          generation = token;
          hasSource = true;
        },
        play: async () => {
          events.onPlaying(generation);
        },
        pause() {},
        stop() {
          hasSource = false;
        },
        seek() {},
        setVolume() {},
        setMuted() {},
        dispose() {},
      };
    });
  });
  it('refreshes once across midnight and discards the previous account response', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T15:59:59.000Z'));
    const pending = deferred<MusicPage>();
    vi.mocked(musicRepository.recommendations)
      .mockResolvedValueOnce(page(['first']))
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(page(['new']));
    const store = useMusicStore();
    const stop = store.observeDaily();
    try {
      await store.loadFeed('recommend');
      await vi.advanceTimersByTimeAsync(1200);
      expect(store.dailyTrack).toBeUndefined();
      expect(musicRepository.recommendations).toHaveBeenCalledTimes(2);
      useAuthStore().sessionGeneration++;
      await store.loadFeed('recommend');
      pending.resolve(page(['old']));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.dailyTrack?.id).toBe('new');
      expect(musicRepository.recommendations).toHaveBeenCalledTimes(3);
    } finally {
      stop();
      vi.useRealTimers();
    }
  });
  it('resumes the same daily song after reload, then advances the real queue', async () => {
    vi.mocked(musicRepository.recommendations).mockResolvedValue(page(['a', 'b', 'c']));
    const media = useMediaStore();
    media.restoreMemory(null, {
      daily: { day: Math.floor((Date.now() + 28800000) / 86400000), id: 'b' },
    });
    const store = useMusicStore();
    await store.loadFeed('recommend');
    expect(store.dailyTrack?.id).toBe('b');
    expect(media.item).toBeNull();
    await store.toggleDaily();
    ended();
    await vi.waitFor(() => expect(media.item?.id).toBe('c'));
    expect(media.dailyBookmark?.id).toBe('c');
    expect(media.phase).toBe('playing');
  });
  it('shares the daily feed, switches contexts even for the same track and follows the queue', async () => {
    vi.mocked(musicRepository.recommendations).mockResolvedValue(page(['a', 'b']));
    const store = useMusicStore();
    const media = useMediaStore();
    const stop1 = store.observeDaily();
    const stop2 = store.observeDaily();
    try {
      await store.loadFeed('recommend');
      expect(musicRepository.recommendations).toHaveBeenCalledOnce();
      await store.playAll([track('a'), track('other')]);
      expect(store.dailyActive).toBe(false);
      await store.toggleDaily();
      expect(store.dailyActive).toBe(true);
      expect(media.phase).toBe('playing');
      expect(store.queue.tracks.map((t) => t.id)).toEqual(['a', 'b']);
      await media.navigateSource('music', 'next');
      expect(store.dailyTrack?.id).toBe('b');
      await store.toggleDaily();
      expect(media.phase).toBe('paused');
      await store.toggleDaily();
      expect(media.phase).toBe('playing');
    } finally {
      stop1();
      stop2();
    }
  });
  afterEach(() => {
    useMediaStore().stop();
    setMediaEngineFactory(null);
  });
  it('starts from the shared recommendations, then resumes the music queue after a source switch', async () => {
    const music = useMusicStore();
    const media = useMediaStore();
    const first = page(['disabled', 'b', 'c']);
    first.items[0]!.availability = 'unavailable';
    vi.mocked(musicRepository.recommendations).mockResolvedValueOnce(first);
    await media.toggleSource('music');
    expect(music.queue.tracks.map(({ id }) => id)).toEqual(['b', 'c']);
    expect(media.item?.id).toBe('b');
    expect(media.phase).toBe('playing');
    await media.next();
    media.stop();
    await media.toggleSource('music');
    expect(media.item?.id).toBe('c');
    expect(musicRepository.recommendations).toHaveBeenCalledOnce();
  });

  it('cancels an old account’s deferred widget start before requesting any stream', async () => {
    useMusicStore();
    const media = useMediaStore();
    const pending = deferred<MusicPage>();
    vi.mocked(musicRepository.recommendations).mockReturnValueOnce(pending.promise);
    const playing = media.toggleSource('music');
    useAuthStore().sessionGeneration++;
    pending.resolve(page(['prior-account']));
    await playing;
    expect(vi.mocked(musicRepository.recommendations).mock.calls[0]?.[0]?.aborted).toBe(true);
    expect(musicRepository.resolve).not.toHaveBeenCalled();
    expect(media.item).toBeNull();
  });

  it('does not append old-query pages to a new search', async () => {
    const old = deferred<MusicPage>();
    vi.mocked(musicRepository.search)
      .mockResolvedValueOnce(page(['a'], 'more-a'))
      .mockImplementationOnce(() => old.promise)
      .mockResolvedValueOnce(page(['b']));
    const store = useMusicStore();
    await store.runSearch('a');
    const more = store.loadMoreSearch();
    await store.runSearch('b');
    old.resolve(page(['a2'], 'old'));
    await more;
    expect(store.search.items.map((track) => track.id)).toEqual(['b']);
    expect(store.search.cursor).toBeNull();
  });
  it('invalidates a cleared search immediately and deduplicates stalled pages', async () => {
    const old = deferred<MusicPage>();
    vi.mocked(musicRepository.search).mockImplementationOnce(() => old.promise);
    const store = useMusicStore();
    const search = store.runSearch('a');
    store.clearSearch();
    old.resolve(page(['a']));
    await search;
    expect(store.search.query).toBe('');
    expect(store.search.items).toEqual([]);
    vi.mocked(musicRepository.search)
      .mockResolvedValueOnce(page(['b', 'b'], 'same'))
      .mockResolvedValueOnce(page(['b', 'b'], 'same'));
    await store.runSearch('b');
    await store.loadMoreSearch();
    expect(store.search.items).toHaveLength(1);
    expect(store.search.cursor).toBeNull();
  });
  it('cancels feed, access and lyrics projections on account change', async () => {
    const oldFeed = deferred<MusicPage>();
    const oldAccess = deferred<{ granted: boolean; available: boolean }>();
    const oldLyrics = deferred<{ lrc: string | null; providerId: string | null }>();
    vi.mocked(musicRepository.recommendations).mockImplementationOnce(() => oldFeed.promise);
    vi.mocked(musicRepository.access).mockImplementationOnce(() => oldAccess.promise);
    vi.mocked(musicRepository.lyrics).mockImplementation(() => oldLyrics.promise);
    const store = useMusicStore();
    const loading = store.loadFeed('recommend');
    const access = store.refreshAccess();
    await store.playTrack(track('a'));
    useAuthStore().sessionGeneration++;
    oldFeed.resolve(page(['old']));
    oldAccess.resolve({ granted: true, available: true });
    oldLyrics.resolve({ lrc: '[00:01]old', providerId: 'old' });
    await Promise.all([loading, access]);
    await Promise.resolve();
    expect(store.recommend.items).toEqual([]);
    expect(store.lyrics).toBeNull();
    expect(store.access?.granted).toBe(false);
    expect(store.queue.tracks).toEqual([]);
    expect(useMediaStore().item).toBeNull();
  });
  it('ignores an old lyric response after a cache hit or source switch', async () => {
    const store = useMusicStore();
    await store.playTrack(track('b'));
    await Promise.resolve();
    const old = deferred<{ lrc: string | null; providerId: string | null }>();
    vi.mocked(musicRepository.lyrics).mockImplementationOnce(() => old.promise);
    const loading = store.loadLyrics('a');
    await store.loadLyrics('b');
    old.resolve({ lrc: '[00:01]a', providerId: 'a' });
    await loading;
    expect(store.lyrics?.trackId).toBe('b');
    const pending = deferred<{ lrc: string | null; providerId: string | null }>();
    vi.mocked(musicRepository.lyrics).mockImplementationOnce(() => pending.promise);
    const lyric = store.loadLyrics('c');
    useMediaStore().stop();
    pending.resolve({ lrc: 'old', providerId: null });
    await lyric;
    expect(store.lyrics).toBeNull();
  });
  it('keeps current track after clearing upcoming, regardless of repeat', async () => {
    const store = useMusicStore();
    await store.playAll(['a', 'b', 'c'].map(track));
    store.setRepeat('one');
    store.toggleShuffle();
    store.removeAt(0);
    expect(store.queue.current?.id).toBe('a');
    store.removeAt(1);
    expect(store.queue.tracks.map((track) => track.id)).toEqual(['a', 'c']);
    store.clearQueue();
    expect(useMediaStore().item?.id).toBe('a');
    expect(store.queue.tracks).toHaveLength(1);
    expect(useMediaStore().canNext).toBe(false);
    expect(store.stopAfterCurrent).toBe(true);
    ended();
    await Promise.resolve();
    await Promise.resolve();
    expect(useMediaStore().phase).toBe('paused');
    expect(musicRepository.resolve).toHaveBeenCalledTimes(1);
  });
  it('toggles the current track without resolving it again', async () => {
    const store = useMusicStore();
    await store.playTrack(track('a'));
    await store.playTrack(track('a'));
    expect(musicRepository.resolve).toHaveBeenCalledTimes(1);
    expect(useMediaStore().phase).toBe('paused');
  });
});
