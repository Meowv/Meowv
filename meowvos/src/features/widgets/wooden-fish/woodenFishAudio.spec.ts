import { afterEach, expect, it, vi } from 'vitest';
import { createFishAudio } from './woodenFishAudio';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function setup() {
  const start = vi.fn(),
    stop = vi.fn(),
    close = vi.fn(async () => {}),
    volume = { value: 0, setTargetAtTime: vi.fn() };
  const decode = vi.fn(async () => ({}) as AudioBuffer);
  const fetcher = vi.fn(async () => new Response(new Uint8Array([1])));
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = decode;
    },
  );
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      currentTime = 0;
      close = close;
      createGain() {
        return { connect: vi.fn(), gain: volume, context: this };
      }
      createBufferSource() {
        return { start, stop, connect: vi.fn() };
      }
    },
  );
  const pool = createFishAudio(),
    error = vi.fn(),
    one = pool.connect(error),
    two = pool.connect(error);
  return { pool, one, two, start, stop, close, volume, decode, fetcher, error };
}
it('shares one decoded sample, limits polyphony and releases the last client', async () => {
  const { pool, one, two, start, stop, close, volume, decode } = setup();
  await pool.prepare('classic').ready;
  await one.play('classic');
  expect(start).not.toHaveBeenCalled();
  one.setVolume(0.5);
  two.setVolume(1);
  for (let i = 0; i < 4; i++) await one.play('classic');
  expect(volume.value).toBeCloseTo(0.275);
  await two.play('classic');
  expect(decode).toHaveBeenCalledOnce();
  expect(start).toHaveBeenCalledTimes(5);
  expect(stop).toHaveBeenCalledOnce();
  one.setVolume(0);
  expect(stop).toHaveBeenCalledTimes(4);
  one.dispose();
  expect(close).not.toHaveBeenCalled();
  two.dispose();
  expect(close).toHaveBeenCalledOnce();
});
it('drops stale first plays and never queues a burst when decoding finishes', async () => {
  const { one, start } = setup();
  one.setVolume(1);
  await Promise.all([one.play('soft'), one.play('soft'), one.play('soft')]);
  expect(start).toHaveBeenCalledOnce();
  one.dispose();
});
it('does not play a sample more than 150ms late and allows the next strike', async () => {
  const { one, start } = setup();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  one.setVolume(1);
  const pending = one.play('soft');
  clock.mockReturnValue(200);
  await pending;
  expect(start).not.toHaveBeenCalled();
  await one.play('soft');
  expect(start).toHaveBeenCalledOnce();
  one.dispose();
});
it('reports an unavailable sample once and retries on later strikes', async () => {
  const { one, error, fetcher, start } = setup();
  one.setVolume(1);
  fetcher
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockRejectedValueOnce(new Error('offline'));
  await one.play('classic');
  await one.play('classic');
  expect(error).toHaveBeenCalledOnce();
  await one.play('classic');
  expect(start).toHaveBeenCalledOnce();
  one.dispose();
});
