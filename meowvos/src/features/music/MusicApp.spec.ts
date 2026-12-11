import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia, defineStore } from 'pinia';
import { ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { musicRepository } from './services/musicRepository';
import MusicApp from './MusicApp.vue';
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
  },
}));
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
    await wrapper.findAll('.music-nav-item')[2]!.trigger('click');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(musicRepository.search).not.toHaveBeenCalled();
    expect(wrapper.get('.music-heading').text()).toBe(defaultT('music.chart'));
  });
});
