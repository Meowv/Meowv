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
  kind: 'remote',
  mediaType: 'image',
  url: 'https://example.test/wallpaper.webp',
}).desktop.manual;

afterEach(() => vi.resetAllMocks());

it('holds startup readiness until the initial image can be displayed', async () => {
  vi.mocked(prepareWallpaper).mockResolvedValue({
    kind: 'image',
    url: 'https://example.test/wallpaper.webp',
    release: vi.fn(),
  });
  const wrapper = mount(WallpaperSurface, {
    props: { profile: imageProfile, scope: null, scopeVersion: 0, bootBackdrop: true },
  });
  try {
    const ready = vi.fn();
    const visual = wrapper.vm.waitForVisualReady(350, new AbortController().signal).then(ready);
    await flushPromises();
    expect(ready).not.toHaveBeenCalled();
    expect(wrapper.element.style.backgroundColor).toBe(defaultBackground);
    expect(wrapper.get('.wallpaper-layer').classes()).toContain('wallpaper-waiting-frame');
    const image = wrapper.get('img');
    let completeDecode!: () => void;
    image.element.decode = () =>
      new Promise<void>((resolve) => {
        completeDecode = resolve;
      });
    await image.trigger('load');
    expect(ready).not.toHaveBeenCalled();
    completeDecode();
    await visual;
    expect(wrapper.get('.wallpaper-layer').classes()).not.toContain('wallpaper-waiting-frame');
  } finally {
    wrapper.unmount();
  }
});

it('defers the default color while the first daily wallpaper is requested', async () => {
  vi.mocked(prepareWallpaper).mockResolvedValue({
    kind: 'color',
    color: DEFAULT_WALLPAPER_COLOR,
    release: vi.fn(),
  });
  const wrapper = mount(WallpaperSurface, {
    props: {
      profile: defaultWallpaperConfig().desktop.manual,
      scope: null,
      scopeVersion: 0,
      bootBackdrop: true,
      deferInitialColor: true,
    },
  });
  try {
    expect(prepareWallpaper).not.toHaveBeenCalled();
    expect(wrapper.element.style.backgroundColor).toBe(defaultBackground);
    await wrapper.setProps({ deferInitialColor: false });
    await flushPromises();
    expect(wrapper.get('.wallpaper-media').attributes('style')).toContain(defaultBackground);
  } finally {
    wrapper.unmount();
  }
});

it('keeps the fallback visible when the wallpaper is slow and fades in once its frame arrives', async () => {
  vi.useFakeTimers();
  vi.mocked(prepareWallpaper).mockResolvedValue({
    kind: 'image',
    url: 'https://example.test/wallpaper.webp',
    release: vi.fn(),
  });
  const wrapper = mount(WallpaperSurface, {
    props: { profile: imageProfile, scope: null, scopeVersion: 0, bootBackdrop: true },
  });
  try {
    const visual = wrapper.vm.waitForVisualReady(350, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(350);
    await visual;
    expect(wrapper.element.style.backgroundColor).toBe(defaultBackground);
    const layer = wrapper.get('.wallpaper-layer');
    expect(layer.classes()).toContain('wallpaper-waiting-frame');
    await wrapper.get('img').trigger('load');
    expect(layer.classes()).toContain('wallpaper-enter');
    expect(layer.classes()).not.toContain('wallpaper-waiting-frame');
  } finally {
    wrapper.unmount();
    vi.useRealTimers();
  }
});

it('accepts a loaded video poster while the live wallpaper is still pending', async () => {
  const profile = defaultWallpaperConfig({
    kind: 'remote',
    mediaType: 'video',
    url: 'https://example.test/wallpaper.mp4',
    posterUrl: 'https://example.test/poster.webp',
  }).desktop.manual;
  vi.mocked(prepareWallpaper).mockImplementation(() => new Promise(() => {}));
  const wrapper = mount(WallpaperSurface, {
    props: { profile, scope: null, scopeVersion: 0, bootBackdrop: true },
  });
  try {
    const ready = vi.fn();
    const visual = wrapper.vm.waitForVisualReady(350, new AbortController().signal).then(ready);
    const poster = wrapper.get('img');
    expect(poster.classes()).toContain('wallpaper-waiting-frame');
    expect(ready).not.toHaveBeenCalled();
    await poster.trigger('load');
    await visual;
    expect(poster.classes()).not.toContain('wallpaper-waiting-frame');
    expect(wrapper.find('video').exists()).toBe(false);
  } finally {
    wrapper.unmount();
  }
});

it('pauses and resumes the current video without preparing it again', async () => {
  const profile = defaultWallpaperConfig({
    kind: 'remote',
    mediaType: 'video',
    url: 'https://example.test/wallpaper.mp4',
  }).desktop.manual;
  profile.effects.playback = 'always';
  vi.mocked(prepareWallpaper).mockResolvedValue({
    kind: 'video',
    url: 'https://example.test/wallpaper.mp4',
    release: vi.fn(),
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
    kind: 'color',
    color: source.kind === 'color' ? source.color : DEFAULT_WALLPAPER_COLOR,
    release() {},
  }));
  const wrapper = mount(WallpaperSurface, {
    props: { profile: profile('#f8f8f8'), scope: null, scopeVersion: 0, contrastStripHeight: 28 },
  });
  try {
    await flushPromises();
    expect(wrapper.vm.menuBarForeground).toBe('dark');
    await wrapper.setProps({ profile: profile('#f8f8f8', 30) });
    await flushPromises();
    expect(wrapper.vm.menuBarForeground).toBe('light');
    await wrapper.setProps({ profile: profile('#14213d') });
    await flushPromises();
    expect(wrapper.vm.menuBarForeground).toBe('light');
  } finally {
    wrapper.unmount();
  }
});

it('locks menu ink to the first readable frame across playback, resize and tab changes', async () => {
  const url = new URL('/wallpaper.mp4', location.href).href;
  const profile = defaultWallpaperConfig({ kind: 'remote', mediaType: 'video', url }).desktop
    .manual;
  vi.mocked(prepareWallpaper).mockResolvedValue({ kind: 'video', url, release: vi.fn() });
  let channel = 0;
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const time = vi.spyOn(performance, 'now').mockReturnValue(0);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const box = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 960, 640));
  const read = vi.fn(() => ({ data: new Uint8ClampedArray([channel, channel, channel, 255]) }));
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return {
      canvas: this,
      getImageData: read,
      resetTransform: vi.fn(),
      clearRect: vi.fn(),
      setTransform: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
  });
  const wrapper = mount(WallpaperSurface, {
    props: { profile, scope: null, scopeVersion: 0, paused: true, contrastStripHeight: 28 },
  });
  try {
    await flushPromises();
    const video = wrapper.get('video');
    Object.defineProperties(video.element, {
      readyState: { value: 2 },
      videoWidth: { value: 1920 },
      videoHeight: { value: 1080 },
    });
    await video.trigger('loadeddata');
    expect(wrapper.vm.menuBarForeground).toBe('light');

    channel = 255;
    time.mockReturnValue(1499);
    await video.trigger('timeupdate');
    expect(read).toHaveBeenCalledTimes(1);
    time.mockReturnValue(1500);
    await video.trigger('timeupdate');
    expect(wrapper.vm.menuBarForeground).toBe('light');

    hidden.mockReturnValue(true);
    time.mockReturnValue(3000);
    await video.trigger('timeupdate');
    expect(read).toHaveBeenCalledTimes(1);
    expect(wrapper.vm.menuBarForeground).toBe('light');

    hidden.mockReturnValue(false);
    await video.trigger('timeupdate');
    window.dispatchEvent(new Event('resize'));
    document.dispatchEvent(new Event('visibilitychange'));
    await video.trigger('loadeddata');
    expect(read).toHaveBeenCalledTimes(1);
    expect(wrapper.vm.menuBarForeground).toBe('light');
  } finally {
    wrapper.unmount();
    for (const spy of [pause, time, hidden, box, context]) spy.mockRestore();
  }
});

it('uses the static cover for cross-origin video ink without reading canvas pixels', async () => {
  const url = 'https://example.test/wallpaper.mp4';
  const poster = 'https://example.test/poster.jpg';
  const profile = defaultWallpaperConfig({
    kind: 'remote',
    mediaType: 'video',
    url,
    posterUrl: poster,
  }).desktop.manual;
  vi.mocked(prepareWallpaper).mockResolvedValue({ kind: 'video', url, poster, release: vi.fn() });
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const wrapper = mount(WallpaperSurface, {
    props: { profile, scope: null, scopeVersion: 0, paused: true, contrastStripHeight: 28 },
  });
  try {
    await flushPromises();
    const video = wrapper.get('video');
    expect(video.attributes('crossorigin')).toBeUndefined();
    Object.defineProperties(video.element, {
      readyState: { value: 2 },
      videoWidth: { value: 1920 },
    });
    await video.trigger('loadeddata');
    expect(wrapper.vm.hasVideo).toBe(true);
    expect(wrapper.vm.menuBarForeground).toBe('adaptive');
    expect(wrapper.vm.menuBarPoster?.url).toBe(poster);

    await video.trigger('error');
    const image = wrapper.get('img');
    expect(image.attributes('src')).toBe(poster);
    expect(image.attributes('crossorigin')).toBeUndefined();
    Object.defineProperty(image.element, 'naturalWidth', { value: 1920 });
    await image.trigger('load');
    expect(wrapper.vm.menuBarForeground).toBe('adaptive');
    expect(wrapper.vm.menuBarPoster?.url).toBe(poster);
    expect(context).not.toHaveBeenCalled();
  } finally {
    wrapper.unmount();
    context.mockRestore();
    pause.mockRestore();
  }
});

it('crossfades switches in performance playback mode only after the new frame is ready', async () => {
  vi.useFakeTimers();
  vi.mocked(prepareWallpaper).mockImplementation(async (source) => ({
    kind: 'image',
    url: source.kind === 'color' ? '' : source.url,
    release: vi.fn(),
  }));
  const profile = {
    ...imageProfile,
    effects: {
      ...imageProfile.effects,
      playback: 'performance' as const,
      transition: 'fade' as const,
    },
  };
  const wrapper = mount(WallpaperSurface, { props: { profile, scope: null, scopeVersion: 0 } });
  try {
    await flushPromises();
    await wrapper.get('img').trigger('load');
    expect(wrapper.findAll('.wallpaper-layer')).toHaveLength(1);

    const next = {
      ...profile,
      source: {
        kind: 'remote' as const,
        mediaType: 'image' as const,
        url: 'https://example.test/next.webp',
      },
    };
    await wrapper.setProps({ profile: next });
    await flushPromises();
    let layers = wrapper.findAll('.wallpaper-layer');
    expect(layers).toHaveLength(2);
    expect(layers[1]!.classes()).toContain('wallpaper-waiting-frame');
    expect(layers[1]!.classes()).not.toContain('wallpaper-enter');

    await vi.advanceTimersByTimeAsync(1000);
    expect(wrapper.findAll('.wallpaper-layer')).toHaveLength(2);

    await wrapper.findAll('img')[1]!.trigger('load');
    await wrapper.vm.$nextTick();
    layers = wrapper.findAll('.wallpaper-layer');
    expect(layers[1]!.classes()).not.toContain('wallpaper-waiting-frame');
    expect(layers[1]!.classes()).toContain('wallpaper-enter');
    expect(layers[1]!.classes()).not.toContain('wallpaper-zoom');

    await vi.advanceTimersByTimeAsync(664);
    expect(wrapper.findAll('.wallpaper-layer')).toHaveLength(1);

    const zoomProfile = { ...next, effects: { ...next.effects, transition: 'zoom' as const } };
    await wrapper.setProps({ profile: zoomProfile });
    await flushPromises();
    await wrapper.findAll('img').at(-1)!.trigger('load');
    await wrapper.vm.$nextTick();
    const zoomActive = wrapper.findAll('.wallpaper-layer').at(-1)!;
    expect(zoomActive.classes()).toContain('wallpaper-enter');
    expect(zoomActive.classes()).toContain('wallpaper-zoom');

    const noneProfile = {
      ...zoomProfile,
      effects: { ...zoomProfile.effects, transition: 'none' as const },
    };
    await wrapper.setProps({ profile: noneProfile });
    await flushPromises();
    expect(wrapper.findAll('.wallpaper-layer')).toHaveLength(1);
    expect(wrapper.get('.wallpaper-layer').classes()).not.toContain('wallpaper-enter');
  } finally {
    wrapper.unmount();
    vi.useRealTimers();
  }
});

it('finishes a pending switch after the fallback timeout when media never fires load', async () => {
  vi.useFakeTimers();
  vi.mocked(prepareWallpaper).mockImplementation(async (source) => ({
    kind: 'image',
    url: source.kind === 'color' ? '' : source.url,
    release: vi.fn(),
  }));
  const wrapper = mount(WallpaperSurface, {
    props: { profile: imageProfile, scope: null, scopeVersion: 0 },
  });
  try {
    await flushPromises();
    await wrapper.get('img').trigger('load');
    await wrapper.setProps({
      profile: {
        ...imageProfile,
        source: { kind: 'remote', mediaType: 'image', url: 'https://example.test/slow.webp' },
      },
    });
    await flushPromises();
    expect(wrapper.findAll('.wallpaper-layer')).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(wrapper.get('[data-active-wallpaper-layer]').classes()).toContain('wallpaper-enter');
    await vi.advanceTimersByTimeAsync(664);
    expect(wrapper.findAll('.wallpaper-layer')).toHaveLength(1);
  } finally {
    wrapper.unmount();
    vi.useRealTimers();
  }
});
