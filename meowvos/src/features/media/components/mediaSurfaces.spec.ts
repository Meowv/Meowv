import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { useMediaStore, setMediaEngineFactory } from '../store';
import { useMediaSource } from '../useMediaSource';
import MediaArtwork from './MediaArtwork.vue';
import MediaControlCard from './MediaControlCard.vue';
import MediaWidgetContent from './MediaWidgetContent.vue';
import MediaVinylDisc from './MediaVinylDisc.vue';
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
      props: { source: 'radio', size: 'small', t: defaultT },
    });
    const control = mount(MediaControlCard, {
      props: { source: 'radio', size: '4x2', t: defaultT },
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
      props: { source: 'radio', size: 'small', t: defaultT },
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
  it.each(['small', 'medium', 'large'] as const)(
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
      expect(wrapper.find('.media-widget-progress').exists()).toBe(size === 'large');
    },
  );
  it('switches a control card source safely and shows progress in its preview', async () => {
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
    await wrapper.get('.media-control-info').trigger('click');
    expect(open).toHaveBeenCalledTimes(1);
    expect(media.phase).toBe('playing');
    await wrapper.setProps({ source: 'music', preview: true });
    expect(wrapper.find('.media-progress').exists()).toBe(true);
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
      props: { source: 'music', size: 'medium', variant: 'vinyl', t: defaultT },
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
    await vinyl.get('.media-vinyl button').trigger('click');
    await flushPromises();
    expect(prepareStart).toHaveBeenCalledOnce();
    expect(wide.text()).toContain('Night');
    await wide.get('.media-transport-primary').trigger('click');
    expect(vinyl.attributes('data-media-phase')).toBe('paused');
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
    await artwork.get('img').trigger('load');
    await artwork.setProps({ src: '/second.svg' });
    expect(artwork.findAll('img')).toHaveLength(2);
    expect(artwork.get('img.is-loading').attributes('src')).toBe('/second.svg');
    await artwork.get('img.is-loading').trigger('error');
    expect(artwork.find('img').exists()).toBe(false);
    expect(artwork.find('svg').exists()).toBe(true);
  });

  it.each([
    ['music', 'small', 'artwork'],
    ['music', 'medium', 'artwork'],
    ['music', 'medium', 'vinyl'],
    ['music', 'large', 'artwork'],
    ['music', 'large', 'vinyl'],
    ['radio', 'small', 'artwork'],
    ['radio', 'medium', 'waveform'],
    ['radio', 'large', 'waveform'],
  ] as const)('renders the required features for %s %s %s', (source, size, variant) => {
    const widget = mount(MediaWidgetContent, {
      props: { source, size, variant, preview: true, lyric: 'Example lyric', t: defaultT },
    });
    wrappers.push(widget);
    expect(widget.findAll('.media-widget-transport button')).toHaveLength(3);
    expect(widget.find('.media-wave').exists()).toBe(source === 'radio' && size !== 'small');
    expect(widget.find('.media-widget-progress').exists()).toBe(
      source === 'music' && size === 'large',
    );
    expect(widget.find('.media-widget-lyric').exists()).toBe(
      source === 'music' && size === 'large',
    );
    expect(widget.find('button[aria-label="歌词"]').exists()).toBe(false);
  });

  it('renders a radio waveform without a fake progress slider', () => {
    const widget = mount(MediaWidgetContent, {
      props: { source: 'radio', size: 'large', variant: 'waveform', preview: true, t: defaultT },
    });
    wrappers.push(widget);
    expect(widget.find('.media-wave').exists()).toBe(true);
    expect(widget.find('input[type="range"]').exists()).toBe(false);
  });

  it('renders a moonlit label case with an instrumental placeholder and read-only progress', () => {
    const widget = mount(MediaWidgetContent, {
      props: { source: 'music', size: 'large', preview: true, t: defaultT },
    });
    wrappers.push(widget);
    expect(widget.attributes('data-moonlit')).toBeDefined();
    expect(widget.get('.media-widget-lyric').text()).toBe('纯音乐');
    expect(widget.get('input[type="range"]').attributes('disabled')).toBeDefined();
  });

  it('opens the music app from the exhibit surface but not from controls', async () => {
    const widget = mount(MediaWidgetContent, {
      props: { source: 'music', size: 'small', t: defaultT },
    });
    wrappers.push(widget);
    await widget.get('.media-widget-layout').trigger('click');
    expect(widget.emitted('open-app')).toHaveLength(1);
    await widget.get('.media-transport-primary').trigger('click');
    expect(widget.emitted('open-app')).toHaveLength(1);
  });

  it('marks the vinyl tonearm state without relying on the icon alone', async () => {
    const widget = mount(MediaVinylDisc, {
      props: { active: false, phase: 'paused', t: defaultT },
    });
    wrappers.push(widget);
    expect(widget.get('.media-vinyl').attributes('data-vinyl-phase')).toBe('paused');
    expect(widget.find('.media-vinyl-sheen').exists()).toBe(true);
    await widget.setProps({ active: true, phase: 'playing' });
    expect(widget.get('.media-vinyl').attributes('data-vinyl-phase')).toBe('playing');
    expect(widget.get('.media-vinyl').classes()).toContain('is-active');
  });
});
