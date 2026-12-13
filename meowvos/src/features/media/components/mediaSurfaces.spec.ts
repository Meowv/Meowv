import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { useMediaStore, setMediaEngineFactory } from '../store';
import { useMediaSource } from '../useMediaSource';
import * as themes from '../artworkTheme';
import MediaArtwork from './MediaArtwork.vue';
import MediaArtworkBackground from './MediaArtworkBackground.vue';
import MediaControlCard from './MediaControlCard.vue';
import MediaWidgetContent from './MediaWidgetContent.vue';
import MediaProgress from './MediaProgress.vue';
import MediaTransport from './MediaTransport.vue';
import type { MediaSource } from '@/domain/media';
const wrappers: VueWrapper[] = [];
describe('source projections and preview surfaces', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    setMediaEngineFactory((events) => {
      let token = 0;
      return {
        element: null,
        hasSource: true,
        load: (_, generation) => {
          token = generation;
        },
        play: async () => {
          events.onPlaying(token);
        },
        pause() {},
        stop() {},
        seek: vi.fn(),
        setVolume() {},
        setMuted() {},
        dispose() {},
      };
    });
  });
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    useMediaStore().stop();
    setMediaEngineFactory(null);
  });
  it('isolates even identical item ids and updates a dynamic source', async () => {
    const media = useMediaStore();
    const selected = ref<MediaSource>('radio');
    const source = useMediaSource(computed(() => selected.value));
    media.registerAdapter('music', {
      resolve: async () => ({ url: 'https://media.test/music', seekable: true }),
      next: vi.fn(async () => null),
    });
    await media.play({ source: 'music', id: 'same', title: 'song', live: false });
    expect(source.item.value).toBeNull();
    expect(source.phase.value).toBe('idle');
    expect(source.canNext.value).toBe(false);
    await source.toggle();
    await source.next();
    source.seek(1000);
    expect(media.phase).toBe('playing');
    selected.value = 'music';
    expect(source.item.value?.title).toBe('song');
    await source.toggle();
    expect(media.phase).toBe('paused');
  });
  it('starts radio from an idle widget and keeps the inactive controls isolated', async () => {
    const media = useMediaStore();
    const next = vi.fn(async () => null);
    media.registerAdapter('music', {
      resolve: async () => ({ url: 'https://media.test/music', seekable: true }),
      next,
    });
    media.registerAdapter('radio', {
      prepareStart: async () => ({ source: 'radio', id: 'same', title: 'station', live: true }),
      resolve: async () => ({ url: 'https://media.test/radio', seekable: false }),
    });
    await media.play({ source: 'music', id: 'same', title: 'song', live: false });
    const wrapper = mount(MediaWidgetContent, {
      props: { source: 'radio', size: 'medium', t: defaultT },
    });
    wrappers.push(wrapper);
    const play = wrapper.get('.media-widget-transport .media-transport-primary');
    expect(play.attributes('disabled')).toBeDefined();
    expect(play.attributes('aria-label')).toBe('播放');
    expect(play.find('.media-transport-spin').exists()).toBe(false);
    await flushPromises();
    expect(wrapper.text()).toContain('station');
    expect(wrapper.text()).not.toContain('song');
    expect(wrapper.get('button[aria-label="下一电台"]').attributes('disabled')).toBeDefined();
    expect(media.item?.source).toBe('music');
    await wrapper.get('button[aria-label="播放"].media-transport-primary').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('open-app')).toBeUndefined();
    expect(media.phase).toBe('playing');
    expect(media.item?.source).toBe('radio');
    expect(next).not.toHaveBeenCalled();
  });
  it('shows Play during a remembered station lookup and spins only after clicking', async () => {
    const media = useMediaStore();
    const remembered = {
      source: 'radio' as const,
      id: 'saved',
      title: 'Saved station',
      live: true,
    };
    let complete!: (item: typeof remembered) => void;
    const prepareStart = vi.fn(
      () =>
        new Promise<typeof remembered>((done) => {
          complete = done;
        }),
    );
    const resolve = vi.fn(async () => ({ url: 'https://media.test/radio', seekable: false }));
    media.registerAdapter('radio', { prepareStart, resolve });
    media.restoreMemory(null, {
      radio: { item: remembered, positionMs: 0, durationMs: null },
    });

    const widget = mount(MediaWidgetContent, {
      props: { source: 'radio', size: 'medium', t: defaultT },
    });
    const control = mount(MediaControlCard, {
      props: { source: 'radio', size: '2x2', t: defaultT },
    });
    wrappers.push(widget, control);
    const play = widget.get('.media-transport-primary');
    const controlPlay = control.get('.media-transport-primary');
    for (const button of [play, controlPlay]) {
      expect(button.attributes('aria-label')).toBe('播放');
      expect(button.attributes('disabled')).toBeUndefined();
      expect(button.find('.media-transport-spin').exists()).toBe(false);
    }
    expect(prepareStart).toHaveBeenCalledOnce();
    expect(resolve).not.toHaveBeenCalled();
    await play.trigger('click');
    expect(play.attributes('aria-label')).toBe('取消播放');
    expect(controlPlay.find('.media-transport-spin').exists()).toBe(true);
    expect(resolve).not.toHaveBeenCalled();
    complete(remembered);
    await flushPromises();

    expect(resolve).toHaveBeenCalledOnce();
    expect(play.attributes('aria-label')).toBe('暂停');
    expect(controlPlay.attributes('aria-label')).toBe('暂停');
  });
  it('keeps remembered metadata when validation fails and offers a metadata-only retry', async () => {
    const media = useMediaStore();
    const remembered = {
      source: 'radio' as const,
      id: 'saved',
      title: 'Saved station',
      live: true,
    };
    const resolve = vi.fn();
    const prepareStart = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(remembered);
    media.registerAdapter('radio', { prepareStart, resolve });
    media.restoreMemory(null, { radio: { item: remembered, positionMs: 0, durationMs: null } });
    const wrapper = mount(MediaWidgetContent, {
      props: { source: 'radio', size: 'medium', t: defaultT },
    });
    wrappers.push(wrapper);
    expect(wrapper.text()).toContain(remembered.title);

    await flushPromises();
    expect(wrapper.text()).toContain(remembered.title);
    await wrapper.get('.media-transport-primary[aria-label="重试"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('.media-transport-primary').attributes('aria-label')).toBe('播放');
    expect(prepareStart).toHaveBeenCalledTimes(2);
    expect(resolve).not.toHaveBeenCalled();
  });
  it.each(['medium', 'large'] as const)(
    'renders inert %s previews without starting audio',
    async (size) => {
      const factory = vi.fn();
      setMediaEngineFactory(factory);
      const wrapper = mount(MediaWidgetContent, {
        props: { source: 'music', size, preview: true, t: defaultT },
      });
      wrappers.push(wrapper);
      await wrapper.get('.media-transport-primary').trigger('click');
      expect(wrapper.emitted('open-app')).toBeUndefined();
      expect(factory).not.toHaveBeenCalled();
      expect(wrapper.attributes('inert')).toBeDefined();
      expect(wrapper.find('.media-widget-progress').exists()).toBe(false);
    },
  );
  it('switches a control card source safely and keeps previews inert', async () => {
    const media = useMediaStore();
    media.registerAdapter('music', {
      resolve: async () => ({ url: 'https://media.test/music', seekable: true }),
    });
    await media.play({ source: 'music', id: 'song', title: 'Current song', live: false });
    const open = vi.fn();
    const wrapper = mount(MediaControlCard, {
      props: { source: 'music', size: '4x2', t: defaultT, openApp: open },
    });
    wrappers.push(wrapper);
    await wrapper.setProps({ source: 'radio' });
    expect(wrapper.text()).not.toContain('Current song');
    await wrapper.get('.media-transport-primary').trigger('click');
    expect(open).not.toHaveBeenCalled();
    await wrapper.get('.media-widget-text').trigger('click');
    expect(open).toHaveBeenCalledTimes(1);
    expect(media.phase).toBe('playing');
    await wrapper.setProps({ source: 'music', preview: true });
    expect(wrapper.find('.media-progress').exists()).toBe(false);
    await wrapper.get('.media-transport-primary').trigger('click');
    expect(media.phase).toBe('playing');
  });

  it('shares music playback with other widgets and freezes vinyl on pause and unmount', async () => {
    const media = useMediaStore();
    const prepareStart = vi.fn(async () => ({
      source: 'music' as const,
      id: 'song',
      title: 'Night',
      live: false,
    }));
    media.registerAdapter('music', {
      prepareStart,
      resolve: async () => ({ url: 'https://media.test/music', seekable: true }),
    });
    const vinyl = mount(MediaWidgetContent, {
      props: { source: 'music', size: 'large', t: defaultT },
    });
    const wide = mount(MediaWidgetContent, {
      props: { source: 'music', size: 'large', t: defaultT },
    });
    wrappers.push(vinyl, wide);
    await flushPromises();
    expect(vinyl.text()).toContain('Night');
    expect(wide.text()).toContain('Night');
    expect(media.item).toBeNull();
    expect(vinyl.findAll('.media-widget-transport button')).toHaveLength(3);
    expect(vinyl.findAll('.media-transport-primary')).toHaveLength(1);
    const disc = vinyl.get('.media-vinyl-disc').element;
    await vinyl.get('.media-transport-primary').trigger('click');
    await flushPromises();
    expect(prepareStart).toHaveBeenCalledOnce();
    expect(wide.text()).toContain('Night');
    await wide.get('.media-transport-primary').trigger('click');
    expect(vinyl.attributes('data-media-phase')).toBe('paused');
    expect(vinyl.get('.media-vinyl').classes()).not.toContain('is-active');
    expect(vinyl.get('.media-vinyl-disc').element).toBe(disc);
    await wide.get('.media-transport-primary').trigger('click');
    await flushPromises();
    wrappers.shift()?.unmount();
    expect(media.phase).toBe('playing');
  });

  it('keeps the old cover during loading, then falls back when the new cover fails', async () => {
    const artwork = mount(MediaArtwork, {
      props: { src: '/first.svg', smooth: true },
    });
    wrappers.push(artwork);
    await artwork.get('img.is-loading').trigger('load');
    await artwork.setProps({ src: '/second.svg' });
    expect(artwork.findAll('img')).toHaveLength(2);
    expect(artwork.get('img.is-loading').attributes('src')).toBe('/second.svg');
    await artwork.get('img.is-loading').trigger('error');
    expect(artwork.find('.meowv-os-app-art').exists()).toBe(true);
  });

  it.each([
    ['music', 'medium', 'artwork'],
    ['music', 'large', 'vinyl'],
    ['radio', 'medium', 'waveform'],
  ] as const)('renders the required features for %s %s %s', (source, size, variant) => {
    const widget = mount(MediaWidgetContent, {
      props: { source, size, preview: true, t: defaultT },
    });
    wrappers.push(widget);
    expect(widget.findAll('.media-widget-transport button')).toHaveLength(3);
    expect(widget.find('.media-wave').exists()).toBe(variant === 'waveform');
    expect(widget.findAll('.media-wave i')).toHaveLength(variant === 'waveform' ? 13 : 0);
    expect(widget.find('.media-vinyl').exists()).toBe(variant === 'vinyl');
    expect(widget.findAll('.media-transport-primary')).toHaveLength(1);
    expect(widget.find('.media-widget-progress').exists()).toBe(false);
    expect(widget.find('.media-widget-lyric').exists()).toBe(false);
    expect(widget.text()).not.toContain('1:05');
    expect(widget.find('button[aria-label="歌词"]').exists()).toBe(false);
  });

  it('keeps daily discovery independent of the current player', async () => {
    const media = useMediaStore();
    const widget = mount(MediaWidgetContent, {
      props: {
        source: 'music',
        size: 'medium',
        daily: { track: { title: 'Featured', subtitle: 'Artist' } },
        t: defaultT,
      },
    });
    wrappers.push(widget);
    expect(widget.text()).toContain('Featured');
    expect(widget.findAll('.media-transport button')).toHaveLength(1);
    await widget.get('.media-transport-primary').trigger('click');
    expect(widget.emitted('daily-toggle')).toHaveLength(1);
    expect(media.item).toBeNull();
    await widget.setProps({ preview: true });
    expect(widget.text()).not.toContain('Featured');
    await widget.get('.media-transport-primary').trigger('click');
    expect(widget.emitted('daily-toggle')).toHaveLength(1);
  });
  it('renders a radio waveform without a fake progress slider', () => {
    const widget = mount(MediaWidgetContent, {
      props: { source: 'radio', size: 'medium', preview: true, t: defaultT },
    });
    wrappers.push(widget);
    expect(widget.find('.media-wave').exists()).toBe(true);
    expect(widget.find('input[type="range"]').exists()).toBe(false);
  });

  it('omits missing lyrics and exposes a read-only progress bar', async () => {
    const media = useMediaStore();
    media.restoreMemory(null, {
      music: {
        item: { id: 'song', source: 'music', title: 'Track', live: false },
        positionMs: 65000,
        durationMs: 240000,
      },
    });
    const widget = mount(MediaWidgetContent, {
      props: { source: 'music', size: 'medium', t: defaultT },
    });
    wrappers.push(widget);
    expect(widget.find('.media-widget-lyric').exists()).toBe(false);
    expect(widget.find('input[type="range"]').exists()).toBe(false);
    const progress = widget.get('[role="progressbar"]');
    expect(progress.attributes('aria-valuenow')).toBe('65000');
    expect(progress.attributes('aria-valuemax')).toBe('240000');
    await progress.trigger('click');
    expect(widget.emitted('open-app')).toBeUndefined();
  });

  it('opens the music app from the exhibit surface but not from controls', async () => {
    const widget = mount(MediaWidgetContent, {
      props: { source: 'music', size: 'medium', t: defaultT },
    });
    wrappers.push(widget);
    await widget.get('.media-widget-layout').trigger('click');
    expect(widget.emitted('open-app')).toHaveLength(1);
    await widget.get('.media-transport-primary').trigger('click');
    expect(widget.emitted('open-app')).toHaveLength(1);
  });

  it('does not replace the active tint with a late result or sample an offscreen replacement', async () => {
    let finishOld!: (theme: themes.ArtworkTheme) => void;
    const old = new Promise<themes.ArtworkTheme>((resolve) => {
      finishOld = resolve;
    });
    const theme = { primary: '#833', secondary: '#733', canBlur: true };
    const sample = vi
      .spyOn(themes, 'artworkTheme')
      .mockReturnValueOnce(old)
      .mockResolvedValueOnce(theme)
      .mockResolvedValueOnce(null);
    try {
      const background = mount(MediaArtworkBackground, {
        props: { src: '/old.png', widget: true, visible: true },
      });
      wrappers.push(background);
      await background.setProps({ src: '/new.png' });
      await flushPromises();
      finishOld({ ...theme, primary: '#338' });
      await flushPromises();
      expect(background.emitted('theme')).toEqual([[theme]]);
      expect(background.find('img').exists()).toBe(false);

      await background.setProps({ src: '/missing.png', visible: false });
      expect(sample).toHaveBeenCalledTimes(2);
      await background.setProps({ visible: true });
      await flushPromises();
      expect(background.emitted('theme')).toEqual([[theme], [null]]);
      expect(background.get('.media-artwork-layer').attributes('style')).toBeUndefined();
    } finally {
      sample.mockRestore();
    }
  });

  it('uses a display-only tint for unreadable covers and stays neutral for grayscale', async () => {
    const sample = vi
      .spyOn(themes, 'artworkTheme')
      .mockResolvedValueOnce('unreadable')
      .mockResolvedValueOnce(null);
    try {
      const background = mount(MediaArtworkBackground, {
        props: { src: 'https://images.example/blocked.jpg', widget: true },
      });
      wrappers.push(background);
      await flushPromises();
      expect(background.emitted('theme')).toEqual([[null]]);
      const image = background.get('.media-artwork-layer--image-tint img');
      expect(image.attributes('src')).toBe('https://images.example/blocked.jpg');
      expect(image.attributes('crossorigin')).toBeUndefined();
      await image.trigger('error');
      expect(image.classes()).not.toContain('is-ready');
      await image.trigger('load');
      expect(image.classes()).toContain('is-ready');
      await background.setProps({ src: '/grayscale.png' });
      await flushPromises();
      expect(background.find('.media-artwork-layer--image-tint').exists()).toBe(false);
    } finally {
      sample.mockRestore();
    }
  });

  it('leaves an unreadable control-center cover on its normal background', async () => {
    const sample = vi.spyOn(themes, 'artworkTheme').mockResolvedValueOnce('unreadable');
    try {
      const background = mount(MediaArtworkBackground, {
        props: { src: 'https://images.example/blocked.jpg' },
      });
      wrappers.push(background);
      await flushPromises();
      expect(background.find('.media-artwork-layer').exists()).toBe(false);
    } finally {
      sample.mockRestore();
    }
  });

  it('ignores a stale image event when a pending URL is revisited', async () => {
    const artwork = mount(MediaArtwork, { props: { src: '/a.svg', smooth: true } });
    wrappers.push(artwork);
    const old = artwork.get('img.is-loading');
    await artwork.setProps({ src: '/b.svg' });
    await artwork.setProps({ src: '/a.svg' });
    await old.trigger('error');
    expect(artwork.get('img.is-loading').attributes('src')).toBe('/a.svg');
    await artwork.get('img.is-loading').trigger('load');
    expect(artwork.get('img').classes()).not.toContain('is-loading');
  });

  it('does not expose progress without a finite duration', async () => {
    const progress = mount(MediaProgress, {
      props: {
        durationMs: null,
        positionMs: Number.NaN,
        itemId: 'a',
        readOnly: true,
        seekable: false,
        t: defaultT,
      },
    });
    wrappers.push(progress);
    expect(progress.find('[role="progressbar"]').exists()).toBe(false);
    await progress.setProps({ durationMs: 1000 });
    expect(progress.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0');
    await progress.setProps({ itemId: 'b', positionMs: 500 });
    expect(progress.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('500');
  });

  it('preserves range seeking while rejecting a stale or canceled interaction', async () => {
    const progress = mount(MediaProgress, {
      props: { durationMs: 10000, positionMs: 3000, itemId: 'a', seekable: true, t: defaultT },
    });
    wrappers.push(progress);
    const range = progress.get('input');
    await range.trigger('pointerdown');
    await progress.setProps({ itemId: 'b', positionMs: 1000 });
    await range.setValue('4000');
    expect(progress.emitted('seek')).toBeUndefined();
    await range.trigger('pointerdown');
    await range.trigger('pointercancel');
    await range.trigger('change');
    expect(progress.emitted('seek')).toBeUndefined();
    await range.trigger('keydown', { key: 'ArrowRight' });
    await range.setValue('2000');
    expect(progress.emitted('seek')).toEqual([[2000]]);
  });

  it('uses the explicit primary action for both the icon and accessible label', () => {
    const transport = mount(MediaTransport, {
      props: { phase: 'buffering', primaryAction: 'play', t: defaultT },
    });
    wrappers.push(transport);
    const primary = transport.get('.media-transport-primary');
    expect(primary.attributes('aria-label')).toBe('播放');
    expect(primary.find('.media-transport-spin').exists()).toBe(false);
    expect(primary.find('svg.tabler-icon-player-play-filled').exists()).toBe(true);
  });
});
