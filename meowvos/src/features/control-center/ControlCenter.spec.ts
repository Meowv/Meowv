import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import type { MediaItem } from '@/domain/media';
import { setMediaEngineFactory, useMediaStore } from '@/features/media';
import ControlCenter from './ControlCenter.vue';
import { useControlRuntime } from './runtime';
import { useControlCenterStore } from './store';

// 以本地适配器驱动系统媒体状态机，不启动外部目录或媒体服务。
vi.mock('@/features/music', () => ({ useMusicStore: vi.fn() }));
vi.mock('@/features/radio', () => ({ useRadioStore: vi.fn() }));

it('uses the settings appearance order and moves the selection with arrow keys', async () => {
  setActivePinia(createPinia());
  const wrapper = mount(
    defineComponent({
      setup() {
        const runtime = useControlRuntime({
          dynamicWallpaper: false,
          wallpaperPaused: false,
          wallpaperLoading: false,
          toggleWallpaper() {},
          nextWallpaper() {},
          lock() {},
          openApp() {},
        });
        return () => h(ControlCenter, { inset: 0, editing: false, runtime });
      },
    }),
    { attachTo: document.body },
  );
  try {
    const options = wrapper.get('.control-appearance-options').findAll('[role="radio"]');
    expect(options.map((option) => option.text())).toEqual(['跟随系统', '浅色', '深色']);
    await options[0]!.trigger('keydown', { key: 'ArrowLeft' });
    await flushPromises();
    expect(document.activeElement).toBe(options[2]!.element);
    expect(options[2]!.attributes('aria-checked')).toBe('true');
    expect(options.map((option) => option.attributes('tabindex'))).toEqual(['-1', '-1', '0']);
  } finally {
    wrapper.unmount();
  }
});

it('follows the active or paused source without retargeting dedicated cards', async () => {
  setActivePinia(createPinia());
  const media = useMediaStore();
  const controls = useControlCenterStore();
  const openApp = vi.fn();
  let generation = 0;
  const seek = vi.fn();
  setMediaEngineFactory((events) => ({
    element: null,
    hasSource: true,
    load: (_, token) => {
      generation = token;
    },
    play: async () => events.onPlaying(generation),
    pause() {},
    stop() {},
    seek,
    setVolume() {},
    setMuted() {},
    dispose() {},
  }));
  const music: MediaItem = {
    source: 'music',
    id: 'song',
    title: '测试歌曲',
    live: false,
    durationMs: 30_000,
  };
  const radio: MediaItem = { source: 'radio', id: 'station', title: '测试电台', live: true };
  media.registerAdapter('music', {
    resolve: async () => ({ url: 'https://media.test/music', seekable: true }),
  });
  media.registerAdapter('radio', {
    resolve: async () => ({ url: 'https://media.test/live', seekable: false }),
  });
  controls.add('music-playback', '4x2');
  controls.add('radio-playback', '2x2');

  const wrapper = mount(
    defineComponent({
      setup() {
        const runtime = useControlRuntime({
          dynamicWallpaper: false,
          wallpaperPaused: false,
          wallpaperLoading: false,
          toggleWallpaper() {},
          nextWallpaper() {},
          lock() {},
          openApp,
        });
        return () => h(ControlCenter, { inset: 0, editing: false, runtime });
      },
    }),
  );
  try {
    const active = wrapper.get('[data-control-item="control-now-playing"]');
    const dedicatedMusic = wrapper.get('[data-control-item="control-music-playback"]');
    const dedicatedRadio = wrapper.get('[data-control-item="control-radio-playback"]');
    expect(active.text()).toContain('音乐');
    await active.get('.media-widget-art').trigger('click');
    expect(openApp).toHaveBeenLastCalledWith('music');

    await media.play(music);
    await flushPromises();
    expect(active.text()).toContain('测试歌曲');
    expect(dedicatedMusic.text()).toContain('测试歌曲');
    const progress = dedicatedMusic.get<HTMLInputElement>('.media-progress input');
    progress.element.value = '6000';
    await progress.trigger('input');
    await progress.trigger('change');
    expect(seek).toHaveBeenLastCalledWith(6000);

    await media.play(radio);
    await flushPromises();
    expect(active.text()).toContain('测试电台');
    expect(dedicatedRadio.text()).toContain('测试电台');
    expect(dedicatedMusic.text()).toContain('测试歌曲');
    expect(dedicatedMusic.get<HTMLInputElement>('.media-progress input').element.disabled).toBe(
      true,
    );
    expect(active.find('.media-progress').exists()).toBe(false);
    await active.get('.media-widget-art').trigger('click');
    expect(openApp).toHaveBeenLastCalledWith('radio');
    await active.get('button[aria-label="暂停"]').trigger('click');
    expect(media.phase).toBe('paused');
    expect(media.item?.source).toBe('radio');
    expect(active.text()).toContain('测试电台');
    await dedicatedMusic.get('.media-widget-art').trigger('click');
    expect(openApp).toHaveBeenLastCalledWith('music');

    media.stop();
    await flushPromises();
    expect(active.text()).toContain('测试歌曲');
  } finally {
    wrapper.unmount();
    media.stop();
    setMediaEngineFactory(null);
  }
});
