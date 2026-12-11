import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import type { MediaAdapter, MediaItem } from '@/domain/media';
import type { AudioEngine, AudioEngineEvents } from './engine/audioEngine';
import { setMediaEngineFactory, useMediaStore } from './store';

function fakeEngine() {
  let events: AudioEngineEvents | null = null;
  const loads: string[] = [];
  let hasSource = false;
  let generation = 0;
  const engine: AudioEngine = {
    element: null,
    get hasSource() {
      return hasSource;
    },
    load: vi.fn((url: string, token: number) => {
      generation = token;
      loads.push(url);
      hasSource = true;
    }),
    play: vi.fn(async () => {
      events?.onPlaying(generation);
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
  return { factory, engine, loads, generation: () => generation, events: () => events };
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
  afterEach(() => {
    useMediaStore().stop();
    vi.useRealTimers();
  });
  beforeEach(() => {
    setActivePinia(createPinia());
    setMediaEngineFactory(null);
  });

  it('cancels a pending first play without stopping the current source', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    let signal: AbortSignal | undefined;
    const release: { run?: () => void } = {};
    const prepareStart = vi.fn(
      (request: AbortSignal) =>
        new Promise<MediaItem>((resolve) => {
          signal = request;
          release.run = () => resolve(radioItem);
        }),
    );
    store.registerAdapter('music', adapter());
    store.registerAdapter('radio', adapter({ prepareStart }));
    await store.play(musicItem);

    const start = store.toggleSource('radio');
    expect(store.preparingSource).toBe('radio');
    await store.toggleSource('radio');
    release.run?.();
    await start;

    expect(signal?.aborted).toBe(true);
    expect(prepareStart).toHaveBeenCalledOnce();
    expect(store.preparingSource).toBeNull();
    expect(store.phase).toBe('playing');
    expect(fake.loads).toEqual(['https://media.test/m1.mp3']);
  });

  it('plays only the latest first-play request and retries after an empty feed', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const release: { run?: () => void } = {};
    store.registerAdapter(
      'radio',
      adapter({
        prepareStart: () =>
          new Promise((resolve) => {
            release.run = () => resolve(radioItem);
          }),
      }),
    );
    const prepareMusic = vi
      .fn<NonNullable<MediaAdapter['prepareStart']>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(musicItem);
    store.registerAdapter('music', adapter({ prepareStart: prepareMusic }));

    const radio = store.toggleSource('radio');
    await store.toggleSource('music');
    release.run?.();
    await radio;
    expect(fake.loads).toEqual([]);
    expect(store.startErrors.get('music')).toBe('no_media');

    await store.toggleSource('music');
    expect(store.startErrors.has('music')).toBe(false);
    expect(fake.loads).toEqual(['https://media.test/m1.mp3']);
  });

  it('deduplicates metadata and ignores a result superseded by explicit play', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    let finish!: (item: MediaItem) => void;
    const prepareStart = vi.fn(
      () =>
        new Promise<MediaItem>((resolve) => {
          finish = resolve;
        }),
    );
    store.registerAdapter('music', adapter({ prepareStart }));
    const first = store.initializeSource('music');
    const second = store.initializeSource('music');
    expect(prepareStart).toHaveBeenCalledOnce();
    expect(fake.loads).toEqual([]);
    const selected = { ...musicItem, id: 'manual' };
    await store.play(selected);
    finish(musicItem);
    await Promise.all([first, second]);
    expect(store.sourceMemory.get('music')?.item.id).toBe('manual');
    expect(fake.loads).toEqual(['https://media.test/manual.mp3']);
  });

  it('changes a waiting station without taking over music and resumes the remembered position', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const next = { ...radioItem, id: 'b' };
    const music = { ...musicItem, durationMs: 150_000 };
    store.registerAdapter('music', adapter({ prepareStart: () => music }));
    store.registerAdapter(
      'radio',
      adapter({ prepareStart: () => radioItem, next: async () => next }),
    );
    await Promise.all([store.initializeSource('music'), store.initializeSource('radio')]);
    expect(store.phase).toBe('idle');
    expect(fake.loads).toEqual([]);
    await store.toggleSource('music');
    fake.events()?.onTime(19_000, 150_000, fake.generation());
    await store.navigateSource('radio', 'next');
    expect(store.sourceMemory.get('radio')?.item.id).toBe('b');
    expect(store.item?.source).toBe('music');
    expect(fake.loads).toEqual(['https://media.test/m1.mp3']);
    await store.toggleSource('radio');
    expect(store.sourceMemory.get('music')?.positionMs).toBe(19_000);
    expect(store.item?.id).toBe('b');
    expect(store.positionMs).toBe(0);
    await store.toggleSource('music');
    expect(fake.engine.seek).toHaveBeenCalledWith(19_000);
    expect(store.positionMs).toBe(19_000);
  });

  it('restores only metadata and progress from the matching storage scope', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const storage = new MemoryStorageAdapter();
    const serverOrigin = 'https://media.test';
    const viewer = new ScopedStorage(storage, { serverOrigin, userId: 'viewer' });
    const guest = new ScopedStorage(storage, { serverOrigin, userId: null });
    const track = { ...musicItem, durationMs: 120_000 };
    const prepareStart = vi.fn((_, remembered?: MediaItem) => (remembered ? track : null));
    store.registerAdapter('music', adapter({ prepareStart }));
    store.restoreMemory(viewer);
    await store.play(track);
    store.seek(12_000);
    await store.flushMemory();

    store.restoreMemory(guest, await store.readMemory(guest));
    await store.initializeSource('music');
    expect(store.sourceMemory.has('music')).toBe(false);
    store.restoreMemory(viewer, await store.readMemory(viewer));
    await store.initializeSource('music');
    expect(prepareStart.mock.lastCall?.[1]).toMatchObject({ id: track.id });
    expect(store.item).toBeNull();
    expect(store.sourceMemory.get('music')?.positionMs).toBe(12_000);
    expect(fake.loads).toHaveLength(1);
    expect(await viewer.get('media-playback')).not.toContain('.mp3');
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
    await store.resume();
    expect(fake.engine.play).toHaveBeenCalledTimes(1);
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('media intent boundaries', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });
  afterEach(() => {
    useMediaStore().stop();
    setMediaEngineFactory(null);
    vi.useRealTimers();
  });

  it.each(['switch', 'pause', 'stop'] as const)(
    'ignores late navigation after %s',
    async (action) => {
      const fake = fakeEngine();
      setMediaEngineFactory(fake.factory);
      const store = useMediaStore();
      const pending = deferred<MediaItem | null>();
      const selected = vi.fn();
      store.registerAdapter(
        'radio',
        adapter({ next: () => pending.promise, onSelected: selected }),
      );
      store.registerAdapter('music', adapter());
      await store.play(radioItem);
      const navigation = store.next();
      if (action === 'switch') await store.play(musicItem);
      else store[action]();
      pending.resolve({ ...radioItem, id: 'late' });
      await navigation;
      expect(store.item?.id).toBe(
        action === 'switch' ? musicItem.id : action === 'pause' ? radioItem.id : undefined,
      );
      expect(selected).toHaveBeenCalledTimes(1);
      expect(fake.loads.some((url) => url.includes('late'))).toBe(false);
    },
  );

  it('last navigation wins and commits only its candidate', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const jobs = [
      deferred<MediaItem | null>(),
      deferred<MediaItem | null>(),
      deferred<MediaItem | null>(),
    ];
    let index = 0;
    store.registerAdapter('music', adapter({ next: () => jobs[index++]!.promise }));
    await store.play(musicItem);
    const requests = [store.next(), store.next(), store.next()];
    jobs[2]!.resolve({ ...musicItem, id: 'last' });
    jobs[0]!.resolve({ ...musicItem, id: 'old1' });
    jobs[1]!.resolve({ ...musicItem, id: 'old2' });
    await Promise.all(requests);
    expect(store.item?.id).toBe('last');
    expect(fake.loads).toHaveLength(2);
  });

  it('ignores stale ended callbacks, native events and resume failures', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const ended = deferred<MediaItem | null>();
    store.registerAdapter('music', adapter({ onEnded: () => ended.promise }));
    store.registerAdapter('radio', adapter());
    await store.play(musicItem);
    const old = fake.generation();
    fake.events()?.onEnded(old);
    store.pause();
    const resume = deferred<void>();
    fake.engine.play = vi.fn(() => resume.promise);
    const resuming = store.resume();
    fake.engine.play = vi.fn(async () => {
      fake.events()?.onPlaying(fake.generation());
    });
    await store.play(radioItem);
    fake.events()?.onPlaying(old);
    fake.events()?.onTime(123, 999, old);
    fake.events()?.onError(old);
    ended.resolve({ ...musicItem, id: 'late' });
    resume.reject(new Error('old'));
    await resuming;
    await Promise.resolve();
    expect(store.item?.source).toBe('radio');
    expect(store.phase).toBe('playing');
    expect(store.positionMs).toBe(0);
  });

  it('uses real capabilities and ignores invalid numeric inputs', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const next = vi.fn();
    store.registerAdapter(
      'music',
      adapter({ next, capabilities: () => ({ canPrevious: false, canNext: false }) }),
    );
    await store.play(musicItem);
    await store.next();
    store.seek(NaN);
    store.setVolume(Infinity);
    expect(next).not.toHaveBeenCalled();
    expect(fake.engine.seek).not.toHaveBeenCalled();
    expect(store.volume).toBe(1);
  });

  it('times out resolving and waiting for actual playing', async () => {
    vi.useFakeTimers();
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const pending = deferred<{ url: string; seekable: boolean }>();
    store.registerAdapter('music', { resolve: () => pending.promise });
    const playing = store.play(musicItem);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(store.errorCode).toBe('timeout');
    pending.resolve({ url: 'https://media.test/late', seekable: true });
    await playing;
    fake.engine.play = vi.fn(async () => {});
    store.registerAdapter('music', adapter());
    await store.play(musicItem);
    expect(store.phase).toBe('buffering');
    await vi.advanceTimersByTimeAsync(12_000);
    expect(store.phase).toBe('error');
    expect(store.errorCode).toBe('timeout');
  });

  it('rejects a twice expired source and retries it on explicit resume', async () => {
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const resolve = vi.fn(async () => ({
      url: 'https://media.test/expired',
      expiresAt: new Date(0).toISOString(),
      seekable: true,
    }));
    store.registerAdapter('music', { resolve });
    await store.play(musicItem);
    expect(store.errorCode).toBe('source_expired');
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(fake.loads).toEqual([]);
    resolve.mockResolvedValueOnce({
      url: 'https://media.test/fresh',
      expiresAt: new Date(Date.now() + 120000).toISOString(),
      seekable: true,
    });
    await store.resume();
    expect(fake.loads).toEqual(['https://media.test/fresh']);
  });

  it('cancels live retry without a late restart', async () => {
    vi.useFakeTimers();
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    store.registerAdapter('radio', adapter());
    await store.play(radioItem);
    fake.events()?.onError(fake.generation());
    expect(store.phase).toBe('retrying');
    store.pause();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fake.loads).toHaveLength(1);
    expect(store.phase).toBe('paused');
  });
  it('shows pending navigation and bounds it without stopping current audio', async () => {
    vi.useFakeTimers();
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    store.registerAdapter('music', adapter({ next: () => new Promise(() => {}) }));
    await store.play(musicItem);
    const next = store.next();
    expect(store.navigationPending).toBe('next');
    await vi.advanceTimersByTimeAsync(20_000);
    await next;
    expect(store.navigationPending).toBeNull();
    expect(store.navigationError).toBe('navigation_failed');
    expect(store.phase).toBe('playing');
  });
  it('keeps the timeout reason when resume never reaches actual playback', async () => {
    vi.useFakeTimers();
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    store.registerAdapter('music', adapter());
    await store.play(musicItem);
    store.pause();
    fake.engine.play = vi.fn(() => new Promise<void>(() => {}));
    const resuming = store.resume();
    await vi.advanceTimersByTimeAsync(12_000);
    await resuming;
    expect(store.phase).toBe('error');
    expect(store.errorCode).toBe('timeout');
  });
  it('limits live retries to two and does not duplicate history during buffering', async () => {
    vi.useFakeTimers();
    const fake = fakeEngine();
    setMediaEngineFactory(fake.factory);
    const store = useMediaStore();
    const onPlaying = vi.fn();
    store.registerAdapter('radio', adapter({ onPlaying }));
    await store.play(radioItem);
    fake.events()?.onBuffering(fake.generation());
    fake.events()?.onPlaying(fake.generation());
    expect(onPlaying).toHaveBeenCalledTimes(1);
    fake.events()?.onError(fake.generation());
    await vi.advanceTimersByTimeAsync(1000);
    fake.events()?.onError(fake.generation());
    await vi.advanceTimersByTimeAsync(3000);
    fake.events()?.onError(fake.generation());
    await vi.advanceTimersByTimeAsync(30000);
    expect(fake.loads).toHaveLength(3);
    expect(store.phase).toBe('error');
  });
});
