import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStations, mapStation, mapStations, safeIconUrl, safeStreamUrl } from './directory';

const uuid = '123e4567-e89b-12d3-a456-426614174000';

describe('radio directory mapping', () => {
  it('cleans names and keeps safe https artwork', () => {
    const station = mapStation({
      stationuuid: uuid,
      name: '  <b>City</b>   Radio  ',
      countrycode: 'cn',
      favicon: 'https://cdn.test/logo.png',
      url_resolved: 'https://stream.test/live.mp3',
      codec: 'MP3',
      bitrate: 128,
    });
    expect(station).toMatchObject({
      uuid,
      name: 'City Radio',
      countryCode: 'CN',
      iconUrl: 'https://cdn.test/logo.png',
      streamUrl: 'https://stream.test/live.mp3',
      codec: 'MP3',
      bitrate: 128,
      isHls: false,
    });
  });

  it('rejects invalid identifiers, private hosts and http artwork', () => {
    expect(mapStation({ stationuuid: 'nope', name: 'x', url: 'https://a.test/x' })).toBeUndefined();
    expect(
      mapStation({ stationuuid: uuid, name: 'x', url: 'http://127.0.0.1:8080/stream' }),
    ).toBeUndefined();
    expect(
      mapStation({ stationuuid: uuid, name: 'x', url: 'https://user:pass@stream.test/x' }),
    ).toBeUndefined();
    expect(safeIconUrl('http://cdn.test/logo.png')).toBeUndefined();
    expect(safeStreamUrl('javascript:alert(1)')).toBeUndefined();
  });

  it('deduplicates by uuid and drops stations without a stream', () => {
    const raw = [
      { stationuuid: uuid, name: 'A', url: 'https://a.test/a.mp3' },
      { stationuuid: uuid, name: 'A again', url: 'https://a.test/a.mp3' },
      { stationuuid: '123e4567-e89b-12d3-a456-426614174001', name: 'No stream' },
    ];
    expect(mapStations(raw)).toHaveLength(1);
  });

  it('advances offset by raw rows even when duplicates are filtered', async () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      stationuuid: index === 29 ? '123e4567-e89b-12d3-a456-426614174001' : uuid,
      name: `S${index}`,
      url: 'https://a.test/s.mp3',
    }));
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(rows), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const page = await fetchStations({
      scope: { mode: 'country', countryCode: 'CN' },
      offset: 30,
      limit: 30,
      signal: new AbortController().signal,
    });

    expect(page.stations).toHaveLength(2);
    expect(page.nextOffset).toBe(60);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('countrycode=CN'),
      expect.anything(),
    );
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('does not start a request when already aborted', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();
  controller.abort();
  await expect(
    fetchStations({ scope: { mode: 'global' }, offset: 0, limit: 30, signal: controller.signal }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetchMock).not.toHaveBeenCalled();
});
it('falls back to another mirror and stops immediately on rate limiting', async () => {
  const fetchMock = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('network'))
    .mockResolvedValueOnce(new Response('[]'));
  vi.stubGlobal('fetch', fetchMock);
  await fetchStations({
    scope: { mode: 'global' },
    offset: 0,
    limit: 30,
    signal: new AbortController().signal,
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockReset().mockResolvedValue(new Response('', { status: 429 }));
  await expect(
    fetchStations({
      scope: { mode: 'global' },
      offset: 0,
      limit: 30,
      signal: new AbortController().signal,
    }),
  ).rejects.toMatchObject({ code: 'rate_limited' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
