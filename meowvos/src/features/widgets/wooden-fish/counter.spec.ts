import { afterEach, expect, it, vi } from 'vitest';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import type { WoodenFishSynced } from '@/domain/woodenFish';
import { createCounter, dateReader, readStats } from './useWoodenFishCounter';

const key = 'woodenFish.stats.v1';
const day = '2026-12-21';
const saved = { version: 1, total: 100, days: { [day]: 4 } };
function setup() {
  const backend = new MemoryStorageAdapter();
  const scope = (userId: string | null) =>
    new ScopedStorage(backend, { serverOrigin: 'https://example.test', userId });
  return { backend, scope, storage: scope(null) };
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
it('uses the selected calendar day, including midnight and invalid zone fallback', () => {
  const time = new Date('2026-12-20T16:00:00Z');
  expect(dateReader('Asia/Shanghai')(time)).toBe(day);
  expect(dateReader('America/Los_Angeles')(time)).toBe('2026-12-20');
  expect(dateReader('invalid')(time)).toBe(dateReader()(time));
});
it('drops malformed and expired counts without resetting the lifetime total', () => {
  expect(
    readStats(
      {
        version: 1,
        total: 100,
        days: {
          [day]: 5,
          '2026-11-20': 1,
          '2026-11-31': 3,
          '2026-12-20': -2,
          '2026-12-19': 1.5,
          bad: 5,
          '2026-12-18': Number.MAX_VALUE,
        },
      },
      day,
    ),
  ).toEqual({ version: 1, total: 100, days: { [day]: 5 } });
  expect(readStats({ version: 1, total: -1, days: { [day]: 3 } }, day).total).toBe(3);
});
it('merges strikes made during hydration and a delayed write', async () => {
  const { storage, backend } = setup();
  await storage.setJson(key, saved);
  let release!: () => void;
  const wait = new Promise<void>((done) => (release = done));
  const original = backend.set.bind(backend);
  const write = vi.spyOn(backend, 'set').mockImplementationOnce(async (k, v) => {
    await wait;
    await original(k, v);
  });
  const stats = createCounter(storage, vi.fn());
  const stop = stats.attach();
  try {
    for (let i = 0; i < 3; i++) stats.strike(day);
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
    expect(stats.total.value).toBe(103);
    stats.strike('2026-12-22');
    release();
    await stats.flush();
    expect(stats.total.value).toBe(104);
    expect(stats.count(day)).toBe(7);
    expect(stats.count('2026-12-22')).toBe(1);
    expect(await storage.getJson(key)).toMatchObject({ total: 104 });
  } finally {
    release();
    stop();
  }
});
it('throttles a continuous burst, then flushes the remaining strikes', async () => {
  vi.useFakeTimers();
  const { backend, storage } = setup();
  const write = vi.spyOn(backend, 'set');
  const stats = createCounter(storage, vi.fn());
  for (let i = 0; i < 20; i++) {
    stats.strike(day);
    await vi.advanceTimersByTimeAsync(60);
  }
  expect(write).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1000);
  expect(write).toHaveBeenCalledTimes(2);
  expect(await storage.getJson(key)).toMatchObject({ total: 20 });
});
it('retries read and write failures without overwriting history or repeatedly reporting', async () => {
  const { backend, storage } = setup();
  await storage.setJson(key, saved);
  const read = vi.spyOn(backend, 'get').mockRejectedValue(new Error('read'));
  const write = vi.spyOn(backend, 'set');
  const report = vi.fn();
  const stats = createCounter(storage, report);
  const stop = stats.attach();
  try {
    stats.strike(day);
    await stats.flush();
    expect(write).not.toHaveBeenCalled();
    read.mockRestore();
    write.mockRejectedValueOnce(new Error('quota'));
    await stats.flush();
    expect(stats.total.value).toBe(101);
    expect(report).toHaveBeenCalledOnce();
    stats.strike(day);
    await stats.flush();
    expect(await storage.getJson(key)).toMatchObject({ total: 102 });
    expect(stats.total.value).toBe(102);
  } finally {
    stop();
  }
});
it('merges synced counts idempotently and pushes local strikes once', async () => {
  const { storage } = setup();
  let remote: WoodenFishSynced = {
    version: 1,
    total: 150,
    days: { [day]: 9 },
    muted: ['desktop:a'],
  };
  const writes = vi.fn(async (value: WoodenFishSynced) => {
    remote = value;
    return true;
  });
  const stats = createCounter(storage, vi.fn(), { read: () => remote, write: writes });
  await stats.flush();
  expect(stats.total.value).toBe(150);
  expect(stats.count(day)).toBe(9);
  expect(stats.silent('desktop:a')).toBe(true);
  expect(writes).not.toHaveBeenCalled();
  stats.strike(day);
  await stats.flush();
  expect(writes).toHaveBeenCalledOnce();
  expect(remote).toMatchObject({ total: 151, days: { [day]: 10 } });
  await stats.refresh();
  expect(stats.total.value).toBe(151);
  expect(writes).toHaveBeenCalledOnce();
});
it('merges two writers and isolates per-card mute and per-account counts', async () => {
  const { storage, scope } = setup();
  const first = createCounter(storage, vi.fn());
  const second = createCounter(scope(null), vi.fn());
  const other = createCounter(scope('another'), vi.fn());
  first.strike(day);
  second.strike(day);
  other.strike(day);
  await Promise.all([first.flush(), second.flush(), other.flush()]);
  expect(await storage.getJson(key)).toMatchObject({ total: 2 });
  expect(other.total.value).toBe(1);
  first.toggle('desktop:a');
  await first.flush();
  const restored = createCounter(storage, vi.fn());
  await restored.flush();
  expect(restored.silent('desktop:a')).toBe(true);
  expect(restored.silent('center:a')).toBe(false);
  expect(other.silent('desktop:a')).toBe(false);
});
