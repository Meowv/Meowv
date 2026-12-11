import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { mount, type VueWrapper } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { useMediaStore, setMediaEngineFactory } from '../store';
import { useMediaSource } from '../useMediaSource';
import MediaControlCard from './MediaControlCard.vue';
import MediaWidgetContent from './MediaWidgetContent.vue';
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
  it('opens an idle radio widget without controlling active music', async () => {
    const media = useMediaStore();
    const next = vi.fn(async () => null);
    media.registerAdapter('music', {
      resolve: async () => ({ url: 'https://media.test/music', seekable: true }),
      next,
    });
    await media.play({ source: 'music', id: 'same', title: 'song', live: false });
    const wrapper = mount(MediaWidgetContent, {
      props: { source: 'radio', size: 'medium', t: defaultT },
    });
    wrappers.push(wrapper);
    expect(wrapper.text()).not.toContain('song');
    expect(wrapper.findAll('.media-transport-button')).toHaveLength(1);
    await wrapper.get('button[aria-label="打开应用"].media-transport-primary').trigger('click');
    expect(wrapper.emitted('open-app')).toHaveLength(1);
    expect(media.phase).toBe('playing');
    expect(next).not.toHaveBeenCalled();
  });
  it.each(['mini', 'small', 'medium'] as const)(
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
      expect(wrapper.find('.media-widget-progress').exists()).toBe(size === 'medium');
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
    expect(open).toHaveBeenCalledTimes(1);
    expect(media.phase).toBe('playing');
    await wrapper.setProps({ source: 'music', preview: true });
    expect(wrapper.find('.media-progress').exists()).toBe(true);
    await wrapper.get('.media-transport-primary').trigger('click');
    expect(media.phase).toBe('playing');
  });
});
