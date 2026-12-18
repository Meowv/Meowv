import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import { wallpaperRepository } from './catalog/repository';
import type { WallpaperItem, WallpaperPageResult } from './catalog/types';
import { selectedWallpaper } from './detailSelection';
import WallpaperWindow from './WallpaperWindow.vue';
import WallpaperDetailWindow from './WallpaperDetailWindow.vue';
import WallpaperThumbnail from './components/WallpaperThumbnail.vue';
import { catalogSource, useWallpaperStore } from './runtime/store';

vi.mock('./catalog/repository', () => ({
  wallpaperRepository: { categories: vi.fn(), query: vi.fn() },
}));

function item(id: number, title: string): WallpaperItem {
  return {
    id,
    title,
    tags: [],
    author: null,
    deviceType: 'desktop',
    contentType: 'dynamic',
    width: 1920,
    height: 1080,
    durationSeconds: 10,
    remoteCreatedAt: null,
    coverUrl: `https://example.com/${id}.webp`,
    previewVideoUrl: `https://example.com/${id}.mp4`,
  };
}

beforeEach(() => {
  vi.mocked(wallpaperRepository.categories).mockResolvedValue([]);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
});
afterEach(() => {
  selectedWallpaper.value = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it('keeps results visible during debounce and supports loading the next page without scrolling', async () => {
  const cursor = { id: 1, remoteCreatedAt: null };
  vi.mocked(wallpaperRepository.query)
    .mockResolvedValueOnce({ items: [item(1, 'First')], nextCursor: cursor, hasMore: true })
    .mockResolvedValueOnce({ items: [item(2, 'Second')], nextCursor: null, hasMore: false });
  const wrapper = mount(WallpaperWindow, { global: { plugins: [createPinia()] } });
  try {
    await flushPromises();
    expect(wrapper.get('[data-wallpaper-id="1"]').text()).toContain('First');
    expect(wrapper.get('.wallpaper-favorite').attributes('aria-label')).toContain('收藏「First · ');
    await wrapper
      .findAll('button')
      .find((button) => button.text() === defaultT('wallpaper.loadMore'))!
      .trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[data-wallpaper-id]')).toHaveLength(2);
    expect(vi.mocked(wallpaperRepository.query).mock.calls[1]?.[0].cursor).toEqual(cursor);

    vi.useFakeTimers();
    let complete!: (page: WallpaperPageResult) => void;
    vi.mocked(wallpaperRepository.query).mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    await wrapper.get('input[type="search"]').setValue('third');
    expect(wrapper.findAll('[data-wallpaper-id]')).toHaveLength(2);
    expect(wrapper.text()).not.toContain(defaultT('wallpaper.empty'));
    await vi.advanceTimersByTimeAsync(180);
    complete({ items: [item(3, 'Third')], nextCursor: null, hasMore: false });
    await flushPromises();
    expect(wrapper.findAll('.wallpaper-card-title').map((card) => card.text())).toEqual(['Third']);
  } finally {
    wrapper.unmount();
  }
});

it('keeps the thumbnail poster after a video fails while the pointer stays over the card', async () => {
  const selected = item(1, 'First');
  const wrapper = mount(WallpaperThumbnail, {
    props: { url: selected.coverUrl, videoUrl: selected.previewVideoUrl },
  });
  try {
    await wrapper.trigger('mouseenter');
    await wrapper.get('video').trigger('error');
    expect(wrapper.find('video').exists()).toBe(false);
    expect(wrapper.get('img').attributes('src')).toBe(selected.coverUrl);
    await wrapper.trigger('mouseleave');
    await wrapper.trigger('mouseenter');
    expect(wrapper.find('video').exists()).toBe(false);
    await wrapper.setProps({ videoUrl: 'https://example.com/replacement.mp4' });
    expect(wrapper.find('video').exists()).toBe(true);
  } finally {
    wrapper.unmount();
  }
});

it('plays the detail preview, falls back to its cover, and offers the original two actions', async () => {
  const selected = item(1, 'First');
  selectedWallpaper.value = selected;
  const pinia = createPinia();
  const wallpaper = useWallpaperStore(pinia);
  const apply = vi.spyOn(wallpaper, 'applyCatalog').mockResolvedValue(false);
  const wrapper = mount(WallpaperDetailWindow, {
    props: { itemId: '1' },
    global: { plugins: [pinia] },
  });
  try {
    expect(wrapper.get('.wallpaper-detail-preview').classes()).toEqual(
      expect.arrayContaining(['overflow-hidden', 'rounded-xl']),
    );
    expect(wrapper.get('video').attributes('src')).toBe(selected.previewVideoUrl);
    await wrapper.get('video').trigger('error');
    expect(wrapper.get('img').attributes('src')).toBe(selected.coverUrl);
    const actions = wrapper.findAll('button');
    expect(actions.map((button) => button.text())).toEqual([
      defaultT('wallpaper.apply'),
      defaultT('wallpaper.favorite'),
    ]);
    await actions[0]!.trigger('click');
    expect(apply).toHaveBeenCalledWith(selected, true);
    expect(actions[0]!.attributes('aria-current')).toBeUndefined();
    await actions[1]!.trigger('click');
    await flushPromises();
    expect(actions[1]!.text()).toBe(defaultT('wallpaper.unfavorite'));
    expect(actions[1]!.attributes('aria-pressed')).toBe('true');
    expect(actions.every((button) => button.classes().includes('desktop-app-button'))).toBe(true);

    const config = structuredClone(wallpaper.state.config);
    config.desktop.manager = 'app';
    config.desktop.app.current = catalogSource(selected);
    wallpaper.restore(null, { ...wallpaper.state, config });
    await flushPromises();
    expect(actions[0]!.attributes('aria-current')).toBe('true');

    await wallpaper.setManager(false);
    await flushPromises();
    expect(actions[0]!.attributes('aria-current')).toBeUndefined();
    expect(actions[1]!.attributes('aria-pressed')).toBe('true');
  } finally {
    wrapper.unmount();
  }
});

it('distinguishes same-title wallpapers and marks the rendered desktop source, not the preview', async () => {
  const first = item(1, '重复标题');
  const second = { ...item(2, '重复标题'), width: null, height: null };
  vi.mocked(wallpaperRepository.query).mockResolvedValue({
    items: [first, second],
    nextCursor: null,
    hasMore: false,
  });
  const pinia = createPinia();
  const wallpaper = useWallpaperStore(pinia);
  const config = structuredClone(wallpaper.state.config);
  config.desktop.manager = 'app';
  config.desktop.app.current = catalogSource(first);
  wallpaper.restore(null, { ...wallpaper.state, config, favorites: [second] });
  const gallery = mount(WallpaperWindow, { global: { plugins: [pinia] } });
  selectedWallpaper.value = second;
  const detail = mount(WallpaperDetailWindow, {
    props: { itemId: '2' },
    global: { plugins: [pinia] },
  });
  try {
    await flushPromises();
    const firstCard = gallery.get('[data-wallpaper-id="1"]');
    const secondCard = gallery.get('[data-wallpaper-id="2"]');
    expect(firstCard.get('.wallpaper-card-main').attributes('aria-label')).toContain('编号 1');
    expect(firstCard.text()).toContain('1920 × 1080');
    expect(firstCard.get('.wallpaper-current').text()).toBe(defaultT('wallpaper.current'));
    expect(secondCard.get('.wallpaper-card-main').attributes('aria-label')).toContain('编号 2');
    expect(secondCard.text()).not.toContain('×');
    expect(secondCard.find('.wallpaper-current').exists()).toBe(false);
    expect(detail.get('[role="status"]').text()).toBe(defaultT('wallpaper.previewOnly'));
    expect(secondCard.get('.wallpaper-favorite').attributes('aria-pressed')).toBe('true');

    const nextConfig = structuredClone(config);
    nextConfig.desktop.app.current = catalogSource(second);
    wallpaper.restore(null, { ...wallpaper.state, config: nextConfig });
    await flushPromises();
    expect(firstCard.find('.wallpaper-current').exists()).toBe(false);
    expect(secondCard.find('.wallpaper-current').exists()).toBe(true);
    expect(detail.get('[role="status"]').text()).toBe(defaultT('wallpaper.current'));
    expect(secondCard.get('.wallpaper-favorite').attributes('aria-pressed')).toBe('true');

    await wallpaper.setManager(false);
    await flushPromises();
    expect(gallery.findAll('.wallpaper-current')).toHaveLength(0);
    expect(detail.get('[role="status"]').text()).toBe(defaultT('wallpaper.previewOnly'));
    expect(secondCard.get('.wallpaper-favorite').attributes('aria-pressed')).toBe('true');
  } finally {
    gallery.unmount();
    detail.unmount();
  }
});
