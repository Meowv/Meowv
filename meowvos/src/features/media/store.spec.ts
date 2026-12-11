import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { MediaAdapter, MediaItem } from '@/domain/media';
import type { AudioEngine, AudioEngineEvents } from './engine/audioEngine';
import { setMediaEngineFactory, useMediaStore } from './store';

function fakeEngine() {
  let events: AudioEngineEvents | null = null;
  const loads: string[] = [];
  let hasSource = false;
  const engine: AudioEngine = {
    element: null,
    get hasSource() {
      return hasSource;
    },
    load: vi.fn((url: string) => {
      loads.push(url);
      hasSource = true;
    }),
    play: vi.fn(async () => {
      events?.onPlaying();
    }),
    pause: vi.fn(),
    stop: vi.fn(() => {
      hasSource = false;
    }),
    seek: vi.fn(),
    setVolume: vi.fn(),
    setMuted: vi.fn(),
    dispose: vi.fn(),
  };
  const factory = (handlers: AudioEngineEvents) => {
    events = handlers;
    return engine;
  };
  return { factory, engine, loads, events: () => events };
}

const radioItem: MediaItem = { source: 'radio', id: 'a', title: 'A', live: true };
const musicItem: MediaItem = { source: 'music', id: 'm1', title: 'M1', live: false };

function adapter(overrides: Partial<MediaAdapter> = {}): MediaAdapter {
  return {
    resolve: async (item) => ({ url: `https://media.test/${item.id}.mp3`, seekable: !item.live }),
    ...overrides,
  };
}

describe('media store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    setMediaEngineFactory(null);
  });

  it('resolves and plays through the adapter', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const onPlaying = vi.fn();
    store.registerAdapter('radio', adapter({ onPlaying }));

    await store.play(radioItem);

    expect(fake.loads).toEqual(['https://media.test/a.mp3']);
    expect(store.phase).toBe('playing');
    expect(onPlaying).toHaveBeenCalledWith(radioItem);
  });

  it('ignores a late resolve after a newer intent', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const release: { run?: () => void } = {};
    const slow: MediaAdapter = {
      resolve: (item) =>
        new Promise((resolve) => {
          if (item.id === 'a')
            release.run = () => resolve({ url: 'https://media.test/a.mp3', seekable: false });
          else resolve({ url: `https://media.test/${item.id}.mp3`, seekable: true });
        }),
    };
    store.registerAdapter('radio', slow);

    const first = store.play(radioItem);
    await store.play({ ...radioItem, id: 'b' });
    release.run?.();
    await first;

    expect(store.item?.id).toBe('b');
    expect(fake.loads).toEqual(['https://media.test/b.mp3']);
  });

  it('does not start playback when paused while resolving', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const release: { run?: () => void } = {};
    store.registerAdapter('radio', {
      resolve: () =>
        new Promise((resolve) => {
          release.run = () => resolve({ url: 'https://media.test/a.mp3', seekable: false });
        }),
    });

    const pending = store.play(radioItem);
    store.pause();
    release.run?.();
    await pending;

    expect(store.phase).toBe('paused');
    expect(fake.loads).toEqual([]);
  });

  it('reports a failed resolve for on-demand tracks', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    store.registerAdapter('music', {
      resolve: async () => {
        throw Object.assign(new Error('vip'), { code: 'vip_required' });
      },
    });

    await store.play(musicItem);

    expect(store.phase).toBe('error');
    expect(store.errorCode).toBe('vip_required');
  });

  it('navigates through adapter next', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const next = vi.fn(async () => ({ ...musicItem, id: 'm2' }));
    store.registerAdapter('music', adapter({ next }));

    await store.play(musicItem);
    await store.next();

    expect(next).toHaveBeenCalled();
    expect(store.item?.id).toBe('m2');
    expect(fake.loads).toEqual(['https://media.test/m1.mp3', 'https://media.test/m2.mp3']);
  });

  it('stops and clears the session', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    store.registerAdapter('music', adapter());

    await store.play(musicItem);
    store.stop();

    expect(store.phase).toBe('idle');
    expect(store.item).toBeNull();
    expect(fake.engine.stop).toHaveBeenCalled();
  });
});
