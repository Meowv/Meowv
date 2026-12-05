import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultWallpaperConfig, DEFAULT_WALLPAPER_COLOR } from '@/domain/wallpaper';
import { prepareWallpaper } from '../runtime/media';
import WallpaperSurface from './WallpaperSurface.vue';

vi.mock('../runtime/media', () => ({ prepareWallpaper: vi.fn() }));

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
    expect(wrapper.attributes('style')).toContain('background-color: rgb(24, 43, 73)');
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
    expect(wrapper.get('.wallpaper-media').attributes('style')).toContain('rgb(24, 43, 73)');
  } finally {
    wrapper.unmount();
  }
});
