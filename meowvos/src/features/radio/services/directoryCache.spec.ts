import { expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { directoryCache } from './directoryCache';
import { canStartStation } from './streamResolver';

const scope = { mode: 'country', countryCode: 'CN' } as const;
const station = {
  uuid: 'aaaaaaaa-bbbb-cccc-dddd-ffffffffffff',
  countryCode: 'CN',
  name: 'A',
  isHls: false,
  bitrate: 128,
  streamUrl: 'https://audio.test/live',
  resolvedStreamUrl: 'https://audio.test/resolved',
};
function setup() {
  const storage = new MemoryStorageAdapter();
  const user = (userId: string | null) =>
    new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId });
  return { guest: user(null), other: user('other') };
}
it('restores only display metadata and offsets within the same account', async () => {
  const { guest, other } = setup();
  const cache = directoryCache(guest);
  await cache.read();
  await cache.save(scope, scope, [station], 60, Date.now());
  await cache.saveCountries([{ code: 'CN', stations: 100 }]);
  const restored = directoryCache(guest);
  const data = await restored.read();
  expect(data).toMatchObject({
    scope,
    nextOffset: 60,
    stations: [{ uuid: station.uuid, bitrate: 128 }],
  });
  expect(canStartStation(data!.stations[0]!)).toBe(true);
  expect(await guest.get('radio-directory-v1')).not.toContain('audio.test');
  expect(await restored.countries()).toEqual([{ code: 'CN', stations: 100 }]);
  expect(await directoryCache(other).read()).toBeUndefined();
  expect(await directoryCache(other).countries()).toBeNull();
});
it('drops invalid optional bitrates without discarding the station list', async () => {
  const { guest } = setup();
  const cache = directoryCache(guest);
  await cache.read();
  await cache.save(
    scope,
    scope,
    [
      station,
      {
        ...station,
        uuid: 'bbbbbbbb-bbbb-cccc-dddd-ffffffffffff',
        bitrate: 0.1,
      },
      {
        ...station,
        uuid: 'cccccccc-bbbb-cccc-dddd-ffffffffffff',
        bitrate: Number.MAX_VALUE,
      },
    ],
    null,
    Date.now(),
  );
  const data = await directoryCache(guest).read();
  expect(data?.stations.map((item) => item.bitrate)).toEqual([128, undefined, undefined]);
});

it('treats invalid, expired and inaccessible data as misses', async () => {
  const { guest } = setup();
  await guest.setJson('radio-directory-v1', [null, {}, { created: Date.now(), stations: [{}] }]);
  const cache = directoryCache(guest);
  expect(await cache.read()).toBeUndefined();
  await cache.save(scope, scope, [station], null, Date.now() - 6 * 3600000);
  expect(await directoryCache(guest).read()).toBeUndefined();
  vi.spyOn(guest, 'getJson').mockRejectedValue(new Error('storage unavailable'));
  expect(await directoryCache(guest).read()).toBeUndefined();
});
