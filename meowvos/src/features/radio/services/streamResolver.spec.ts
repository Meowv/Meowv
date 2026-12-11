import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveStream } from './streamResolver';
import { fetchClickUrl, fetchStation, type RadioStation } from './directory';
vi.mock('./directory', async (original) => ({
  ...(await original<typeof import('./directory')>()),
  fetchClickUrl: vi.fn(),
  fetchStation: vi.fn(),
}));
const station: RadioStation = {
  uuid: '123e4567-e89b-12d3-a456-426614174000',
  name: 'radio',
  countryCode: 'CN',
  isHls: false,
  streamUrl: 'https://stream.test/live.mp3',
};
describe('radio stream cancellation', () => {
  afterEach(() => vi.resetAllMocks());
  it('does not fetch details after cancellation even when click lookup ignores abort', async () => {
    const controller = new AbortController();
    vi.mocked(fetchClickUrl).mockImplementation(async () => {
      controller.abort();
      return undefined;
    });
    await expect(
      resolveStream({ ...station, streamUrl: undefined }, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchStation).not.toHaveBeenCalled();
  });
  it('keeps a known stream when click counting fails', async () => {
    vi.mocked(fetchClickUrl).mockRejectedValue(new TypeError('network'));
    expect(await resolveStream(station, new AbortController().signal)).toMatchObject({
      url: station.streamUrl,
      seekable: false,
    });
    expect(fetchStation).not.toHaveBeenCalled();
  });
  it('rejects an unsupported native HLS stream', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('');
    await expect(
      resolveStream(
        { ...station, isHls: true, streamUrl: 'https://stream.test/live.m3u8' },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'hls_unsupported' });
    vi.restoreAllMocks();
  });
});
