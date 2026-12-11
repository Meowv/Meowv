import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useMediaStore, setMediaEngineFactory } from '@/features/media';
import { useRadioStore } from './store';
import { resolveStream } from './services/streamResolver';
import {
  fetchStation,
  fetchStations,
  type RadioPage,
  type RadioStation,
} from './services/directory';
vi.mock('./services/directory', async (original) => ({
  ...(await original<typeof import('./services/directory')>()),
  fetchStation: vi.fn(),
  fetchStations: vi.fn(),
  fetchCountries: vi.fn(),
}));
vi.mock('./services/streamResolver', async (original) => ({
  ...(await original<typeof import('./services/streamResolver')>()),
  resolveStream: vi.fn(async (station: RadioStation) => ({
    url: station.streamUrl,
    seekable: false,
  })),
}));
const station = (id: string): RadioStation => ({
  uuid: id,
  name: id,
  countryCode: 'CN',
  isHls: false,
  streamUrl: `https://media.test/${id}`,
});
const page = (ids: string[], nextOffset: number | null = null): RadioPage => ({
  stations: ids.map(station),
  nextOffset,
});
describe('radio playback context', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    setMediaEngineFactory((events) => {
      let token = 0;
      return {
        element: null,
        hasSource: true,
        load: (_, generation) => {
          token = generation;
        },
        play: async () => events.onPlaying(token),
        pause() {},
        stop() {},
        seek() {},
        setVolume() {},
        setMuted() {},
        dispose() {},
      };
    });
  });
  afterEach(() => {
    useMediaStore().stop();
    setMediaEngineFactory(null);
  });
  it('loads the directory on the first widget play and resumes the last selected station', async () => {
    const radio = useRadioStore();
    const media = useMediaStore();
    vi.mocked(fetchStations).mockResolvedValueOnce(page(['a', 'b']));
    await media.toggleSource('radio');
    expect(media.item?.id).toBe('a');
    expect(radio.history.played).toEqual(['a']);
    await media.next();
    media.stop();
    await media.toggleSource('radio');
    expect(media.item?.id).toBe('b');
    expect(radio.history.played).toEqual(['a', 'b']);
    expect(fetchStations).toHaveBeenCalledOnce();
  });

  it('validates the remembered station by id before loading a general list', async () => {
    useRadioStore();
    const media = useMediaStore();
    vi.mocked(fetchStation).mockResolvedValueOnce(station('b'));
    media.restoreMemory(null, {
      radio: {
        item: { source: 'radio', id: 'b', title: 'b', live: true },
        positionMs: 0,
        durationMs: null,
      },
    });

    await media.initializeSource('radio');
    expect(fetchStation).toHaveBeenCalledWith('b', expect.any(AbortSignal));
    expect(fetchStations).not.toHaveBeenCalled();
    expect(resolveStream).not.toHaveBeenCalled();
    expect(media.sourceMemory.get('radio')?.item.id).toBe('b');
  });

  it('uses the ordered directory snapshot and keeps it when browsing another scope', async () => {
    const store = useRadioStore();
    const media = useMediaStore();
    vi.mocked(fetchStations)
      .mockResolvedValueOnce(page(['a', 'b', 'c', 'd']))
      .mockResolvedValueOnce(page(['x', 'y']));
    await store.setScope({ mode: 'country', countryCode: 'CN' });
    await store.playStation(store.stations[2]!);
    expect(media.canNext).toBe(true);
    await store.setScope({ mode: 'country', countryCode: 'US' });
    await media.next();
    expect(media.item?.id).toBe('d');
    expect(media.canNext).toBe(false);
    expect(store.stations.map((station) => station.uuid)).toEqual(['x', 'y']);
    await store.playStation(store.stations[0]!);
    expect(store.history.played).toEqual(['x']);
    await media.next();
    expect(media.item?.id).toBe('y');
  });
  it('loads the next playback page in its original scope and preserves browse results', async () => {
    const store = useRadioStore();
    const media = useMediaStore();
    vi.mocked(fetchStations)
      .mockResolvedValueOnce(page(['a', 'b'], 30))
      .mockResolvedValueOnce(page(['x']))
      .mockResolvedValueOnce(page(['b', 'c']));
    await store.setScope({ mode: 'country', countryCode: 'CN' });
    await store.playStation(store.stations[1]!);
    await store.setScope({ mode: 'country', countryCode: 'US' });
    await media.next();
    expect(media.item?.id).toBe('c');
    expect(fetchStations).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: { mode: 'country', countryCode: 'CN' }, offset: 30 }),
    );
    expect(store.stations.map((station) => station.uuid)).toEqual(['x']);
  });
  it('retains a failed page offset for retry without interrupting playback', async () => {
    const store = useRadioStore();
    const media = useMediaStore();
    vi.mocked(fetchStations)
      .mockResolvedValueOnce(page(['a'], 30))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(page(['b']));
    await store.setScope({ mode: 'global' });
    await store.playStation(store.stations[0]!);
    await media.next();
    expect(media.item?.id).toBe('a');
    expect(media.phase).toBe('playing');
    expect(media.navigationError).toBe('navigation_failed');
    await media.next();
    expect(media.item?.id).toBe('b');
  });
});
