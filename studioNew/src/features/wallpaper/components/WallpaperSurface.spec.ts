import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultWallpaperConfig, DEFAULT_WALLPAPER_COLOR } from '@/domain/wallpaper';
import { prepareWallpaper } from '../runtime/media';
import WallpaperSurface from './WallpaperSurface.vue';

vi.mock('../runtime/media', () => ({ prepareWallpaper: vi.fn() }));

const defaultColorStyle = document.createElement('span').style;
defaultColorStyle.backgroundColor = DEFAULT_WALLPAPER_COLOR;
const defaultBackground = defaultColorStyle.backgroundColor;

const imageProfile = defaultWallpaperConfig({
  kind: 'remote', mediaType: 'image', url: 'https://example.test/wallpaper.webp',
}).desktop.manual;

afterEach(() => vi.resetAllMocks());

it('keeps a black background until the first wallpaper image can be displayed', async () => {
  vi.mocked(prepareWallpaper).mockResolvedValue({
    kind: 'image', url: 'https://example.test/wallpaper.webp', release: vi.fn(),
  });
  const wrapper = mount(WallpaperSurface, {
    props: { profile: imageProfile, scope: null, scopeVersion: 0, bootBackdrop: true },
  });
  try {
    expect(wrapper.attributes('style')).toContain('background-color: rgb(0, 0, 0)');
    await flushPromises();
    expect(wrapper.attributes('style')).toContain('background-color: rgb(0, 0, 0)');
    await wrapper.get('img').trigger('load');
    expect(wrapper.attributes('style')).toContain(`background-color: ${defaultBackground}`);
  } finally {
    wrapper.unmount();
  }
});

it('defers the default color while the first daily wallpaper is requested', async () => {
  vi.mocked(prepareWallpaper).mockResolvedValue({
    kind: 'color', color: DEFAULT_WALLPAPER_COLOR, release: vi.fn(),
  });
  const wrapper = mount(WallpaperSurface, {
    props: {
      profile: defaultWallpaperConfig().desktop.manual, scope: null, scopeVersion: 0,
      bootBackdrop: true, deferInitialColor: true,
    },
  });
  try {
    expect(prepareWallpaper).not.toHaveBeenCalled();
    expect(wrapper.element.style.backgroundColor).toBe('rgb(0, 0, 0)');
    await wrapper.setProps({ deferInitialColor: false });
    await flushPromises();
    expect(wrapper.get('.wallpaper-media').attributes('style')).toContain(defaultBackground);
  } finally {
    wrapper.unmount();
  }
});

it('pauses and resumes the current video without preparing it again', async () => {
  const profile = defaultWallpaperConfig({
    kind: 'remote', mediaType: 'video', url: 'https://example.test/wallpaper.mp4',
  }).desktop.manual;
  profile.effects.playback = 'always';
  vi.mocked(prepareWallpaper).mockResolvedValue({
    kind: 'video', url: 'https://example.test/wallpaper.mp4', release: vi.fn(),
  });
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const wrapper = mount(WallpaperSurface, { props: { profile, scope: null, scopeVersion: 0 } });
  try {
    await flushPromises();
    const video = wrapper.get('video').element;
    expect(wrapper.vm.hasVideo).toBe(true);
    expect(play).toHaveBeenCalledOnce();
    await wrapper.setProps({ paused: true });
    await flushPromises();
    expect(pause).toHaveBeenCalledOnce();
    await wrapper.setProps({ paused: false });
    await flushPromises();
    expect(play).toHaveBeenCalledTimes(2);
    expect(wrapper.get('video').element).toBe(video);
    expect(prepareWallpaper).toHaveBeenCalledOnce();
  } finally {
    wrapper.unmount();
    play.mockRestore();
    pause.mockRestore();
  }
});


it('chooses readable menu bar ink from the applied color and brightness', async () => {
  const profile = (color: string, brightness = 100) => {
    const profile = defaultWallpaperConfig({ kind: 'color', color }).desktop.manual;
    return { ...profile, effects: { ...profile.effects, brightness } };
  };
  vi.mocked(prepareWallpaper).mockImplementation(async (source) => ({
    kind: 'color', color: source.kind === 'color' ? source.color : DEFAULT_WALLPAPER_COLOR, release() {},
  }));
  const wrapper = mount(WallpaperSurface, {
    props: { profile: profile('#f8f8f8'), scope: null, scopeVersion: 0, contrastStripHeight: 28 },
  });
  try {
    await flushPromises();
    expect(wrapper.vm.darkInk).toBe(true);
    await wrapper.setProps({ profile: profile('#f8f8f8', 30) });
    await flushPromises();
    expect(wrapper.vm.darkInk).toBe(false);
    await wrapper.setProps({ profile: profile('#14213d') });
    await flushPromises();
    expect(wrapper.vm.darkInk).toBe(false);
  } finally {
    wrapper.unmount();
  }
});
