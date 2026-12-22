import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia, defineStore } from 'pinia';
import { ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { setMediaEngineFactory, useMediaStore } from '@/features/media';
import { defaultT } from '@/i18n';
import { musicRepository } from './services/musicRepository';
import MusicApp from './MusicApp.vue';
import { useMusicStore } from './store';
import type { MusicTrack } from './types';
import type { WindowCommand } from '@/shared/windows/commands';
const commands = vi.hoisted(() => vi.fn());
vi.mock('@/shared/windows/commands', () => ({ useWindowCommands: commands }));
vi.mock('@/features/account', () => ({
  useAuthStore: defineStore('test-auth', () => ({ sessionGeneration: ref(0) })),
}));
vi.mock('./services/musicRepository', () => ({
  musicRepository: {
    recommendations: vi.fn(),
    radio: vi.fn(),
    chart: vi.fn(),
    search: vi.fn(),
    access: vi.fn(),
    resolve: vi.fn(),
    lyrics: vi.fn(),
  },
}));
const track = (title: string, availability = 'candidate'): MusicTrack => ({
  id: title,
  title,
  artists: [],
  album: null,
  durationMs: null,
  coverUrl: null,
  isrc: null,
  availability,
});

function mockPlayback() {
  vi.mocked(musicRepository.resolve).mockResolvedValue({
    url: 'https://media.test/music',
    seekable: true,
    providerId: 'p',
  });
  vi.mocked(musicRepository.lyrics).mockResolvedValue({ lrc: null, providerId: null });
  let generation = 0;
  setMediaEngineFactory((events) => ({
    element: null,
    hasSource: true,
    load: (_, token) => {
      generation = token;
    },
    play: async () => events.onPlaying(generation),
    pause() {},
    stop() {},
    seek() {},
    setVolume() {},
    setMuted() {},
    dispose() {},
  }));
}

let wrapper: VueWrapper;
describe('music window navigation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.mocked(musicRepository.recommendations).mockResolvedValue({
      items: [],
      nextCursor: null,
      partial: false,
      warnings: [],
    });
    vi.mocked(musicRepository.radio).mockResolvedValue({
      items: [],
      nextCursor: null,
      partial: false,
      warnings: [],
    });
    vi.mocked(musicRepository.chart).mockResolvedValue({
      chart: 'chart',
      period: 'period',
      items: [],
    });
    vi.mocked(musicRepository.access).mockResolvedValue({ available: false, granted: false });
    wrapper = mount(MusicApp, { props: { t: defaultT } });
  });
  afterEach(() => {
    wrapper.unmount();
    useMediaStore().stop();
    setMediaEngineFactory(null);
    vi.useRealTimers();
  });
  it('uses the same queue view for the sidebar and player and caches loaded feeds', async () => {
    await flushPromises();
    const queueNav = wrapper
      .findAll('.music-nav-item')
      .find((button) => button.text() === defaultT('music.queue'))!;
    await queueNav.trigger('click');
    expect(wrapper.find('.music-queue').exists()).toBe(true);
    await wrapper.get('.music-player-side button[aria-label="播放队列"]').trigger('click');
    expect(wrapper.find('.music-queue').exists()).toBe(false);
    await wrapper.get('.music-player-side button[aria-label="播放队列"]').trigger('click');
    expect(wrapper.find('.music-queue').exists()).toBe(true);
    await wrapper.findAll('.music-nav-item')[0]!.trigger('click');
    await flushPromises();
    expect(musicRepository.recommendations).toHaveBeenCalledTimes(1);
  });
  it('mirrors queue and lyrics without changing the playback instance or navigation search', async () => {
    await flushPromises();
    mockPlayback();
    const store = useMusicStore();
    await store.playAll([track('正在播放')]);
    const player = useMediaStore();
    const item = player.item;
    const input = wrapper.get<HTMLInputElement>('input[type="search"]');
    await input.setValue('保留关键词');
    const read = commands.mock.calls[0]?.[0] as () => WindowCommand[];
    function get(id: string) {
      return read().find((entry) => entry.id === id)!;
    }
    await get('view.playback-queue').invoke('menu');
    await flushPromises();
    expect(get('view.playback-queue').checked).toBe(true);
    expect(
      wrapper.get('.music-player-side [aria-label="播放队列"]').attributes('aria-pressed'),
    ).toBe('true');
    await get('view.lyrics').invoke('menu');
    await flushPromises();
    expect(wrapper.get('.music-player-side [aria-label="歌词"]').attributes('aria-pressed')).toBe(
      'true',
    );
    expect(get('view.playback-queue').checked).toBe(false);
    expect(get('view.lyrics').checked).toBe(true);
    await get('view.lyrics').invoke('menu');
    await flushPromises();
    expect(input.element.value).toBe('保留关键词');
    expect(player.item).toBe(item);
    expect(player.phase).toBe('playing');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input.element.dispatchEvent(escape);
    await flushPromises();
    expect(escape.defaultPrevented).toBe(true);
    expect(input.element.value).toBe('');
    expect(player.item).toBe(item);
    expect(player.phase).toBe('playing');
    expect(musicRepository.resolve).toHaveBeenCalledOnce();
  });
  it('opens lyrics from the now-playing area without a nested background panel', async () => {
    await flushPromises();
    mockPlayback();
    await useMusicStore().playAll([track('正在播放')]);
    await wrapper.get('.media-player-now').trigger('click');
    expect(wrapper.find('.music-lyrics').exists()).toBe(true);
    expect(wrapper.find('.music-lyrics .media-artwork-background').exists()).toBe(false);
    await wrapper.get('.media-player-now').trigger('click');
    expect(wrapper.find('.music-lyrics').exists()).toBe(false);
  });
  it('keeps the next button, queue groups and original row actions in sync', async () => {
    await flushPromises();
    mockPlayback();
    const store = useMusicStore();
    await store.playAll(['尘埃', '嗯', '成全'].map((title) => track(title)));
    const next = wrapper.get<HTMLButtonElement>('button[aria-label="下一首"]');
    await next.trigger('click');
    await flushPromises();
    await wrapper.get('.music-player-side button[aria-label="播放队列"]').trigger('click');
    const labels = () => wrapper.findAll('.music-queue-head > span').map((el) => el.text());
    const rows = () => wrapper.findAll('[data-queue-play] strong').map((el) => el.text());
    expect(wrapper.get('.music-queue-now strong').text()).toBe('嗯');
    expect(labels()).toEqual(['待播 · 1 首', '当前歌曲之前 · 1 首']);
    expect(rows()).toEqual(['成全', '尘埃']);
    await next.trigger('click');
    await flushPromises();
    expect(wrapper.get('.music-queue-now strong').text()).toBe('成全');
    expect(next.element.disabled).toBe(true);
    expect(labels()).toEqual(['待播 · 0 首', '当前歌曲之前 · 2 首']);
    await wrapper.get('[data-queue-play]').trigger('click');
    await flushPromises();
    expect(wrapper.get('.music-queue-now strong').text()).toBe('尘埃');
    expect(next.element.disabled).toBe(false);
    await next.trigger('click');
    await flushPromises();
    store.setRepeat('all');
    await flushPromises();
    expect(labels()).toEqual(['待播 · 2 首']);
    expect(rows()).toEqual(['成全', '尘埃']);
    await wrapper.get('button[aria-label="移除《尘埃》"]').trigger('click');
    expect(store.queue.current?.title).toBe('嗯');
    expect(rows()).toEqual(['成全']);
    store.setRepeat('one');
    await flushPromises();
    expect(labels()).toEqual(['手动切歌 · 1 首']);
    store.toggleShuffle();
    await flushPromises();
    expect(labels()).toEqual(['手动随机切歌 · 1 首']);
    store.setRepeat('off');
    await flushPromises();
    expect(labels()).toEqual(['随机候选 · 1 首']);
    await wrapper.get('.music-queue-clear button').trigger('click');
    expect(rows()).toEqual([]);
    expect(next.element.disabled).toBe(true);
  });
  it('counts loaded search candidates across pages and only queues eligible tracks', async () => {
    await flushPromises();
    mockPlayback();
    vi.useFakeTimers();
    vi.mocked(musicRepository.search)
      .mockResolvedValueOnce({
        items: [track('暂缺来源', 'unavailable'), track('未知状态', 'unknown')],
        nextCursor: 'page2',
        partial: false,
        warnings: [],
      })
      .mockResolvedValueOnce({
        items: [track('可尝试'), track('试听', 'preview')],
        nextCursor: null,
        partial: false,
        warnings: [],
      });
    await wrapper.get('input[type="search"]').setValue('王菲');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    const summary = wrapper.get('.music-summary');
    const playResults = wrapper.get<HTMLButtonElement>('.music-play-all');
    expect(summary.text()).toBe('已加载 2 首 · 0 首可尝试播放');
    expect(playResults.element.disabled).toBe(true);
    expect(playResults.text()).toBe('播放可用歌曲');
    expect(
      wrapper.get<HTMLButtonElement>('button[aria-label="暂缺来源 · 目录标记为暂不可播"]').element
        .disabled,
    ).toBe(true);
    expect(wrapper.get('.music-track-list').text()).toContain('暂不可播');
    await wrapper.get('.music-more').trigger('click');
    await flushPromises();
    expect(summary.text()).toBe('已加载 4 首 · 2 首可尝试播放');
    expect(playResults.element.disabled).toBe(false);
    expect(musicRepository.resolve).not.toHaveBeenCalled();
    await playResults.trigger('click');
    await flushPromises();
    expect(useMusicStore().queue.tracks.map(({ title }) => title)).toEqual(['可尝试', '试听']);
    expect(musicRepository.resolve).toHaveBeenCalledOnce();
    expect(musicRepository.resolve).toHaveBeenCalledWith('可尝试', expect.any(AbortSignal));
  });
  it('opens daily discovery from a widget over an existing search, without reloading', async () => {
    await flushPromises();
    expect(wrapper.find('.discovery').exists()).toBe(true);
    expect(musicRepository.chart).toHaveBeenCalledOnce();
    await wrapper.get('input[type="search"]').setValue('old');
    useMusicStore().dailyRequested = true;
    await flushPromises();
    expect(wrapper.get('.music-heading').text()).toBe(defaultT('music.daily'));
    expect(useMusicStore().dailyRequested).toBe(false);
    expect(useMusicStore().search.query).toBe('');
    expect(musicRepository.recommendations).toHaveBeenCalledOnce();
  });
  it('clears immediately and cancels a debounced search when switching navigation', async () => {
    await flushPromises();
    vi.useFakeTimers();
    const input = wrapper.get('input[type="search"]');
    await input.setValue('song');
    expect(wrapper.text()).toContain(defaultT('music.loading'));
    await input.setValue('');
    await vi.advanceTimersByTimeAsync(300);
    expect(musicRepository.search).not.toHaveBeenCalled();
    await input.setValue('old');
    await wrapper
      .findAll('.music-nav-item')
      .find((button) => button.text() === defaultT('music.chart'))!
      .trigger('click');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(musicRepository.search).not.toHaveBeenCalled();
    expect(wrapper.get('.music-heading').text()).toBe(defaultT('music.chart'));
  });
});
