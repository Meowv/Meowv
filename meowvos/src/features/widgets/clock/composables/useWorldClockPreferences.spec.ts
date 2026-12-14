import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, ref, shallowRef } from 'vue';
import { expect, it } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter, type AsyncStorage } from '@/core/storage/storage';
import { cityById } from '@/shared/time/timeZoneCities';
import {
  MAX_WORLD_CLOCK_CITIES,
  restoreWorldClockPreferences,
  useWorldClockPreferences,
} from './useWorldClockPreferences';

const scope = (userId: string | null = 'a') => ({
  serverOrigin: 'https://meowv-os.example',
  userId,
});

function open(scopeStorage: ReturnType<typeof shallowRef<ScopedStorage | null>>) {
  let app!: ReturnType<typeof useWorldClockPreferences>;
  const component = defineComponent({
    setup() {
      app = useWorldClockPreferences();
      return () => null;
    },
  });
  const wrapper = mount(component, {
    global: {
      provide: {
        [BOOT_RESULT_KEY as symbol]: {
          scopeReady: ref(true),
          scopeKey: ref(1),
          storageError: ref(false),
          scopeStorage,
        },
      },
    },
  });
  return { app, close: () => wrapper.unmount() };
}

class FailingStorage implements AsyncStorage {
  readonly kind = 'memory' as const;

  async get(): Promise<string | null> {
    return null;
  }

  async set(): Promise<void> {
    throw new Error('read-only');
  }

  async remove(): Promise<void> {}

  async keys(): Promise<string[]> {
    return [];
  }
}

it('starts from the default cities when nothing was saved', async () => {
  const window = open(shallowRef<ScopedStorage | null>(null));
  try {
    await flushPromises();
    expect(window.app.ready.value).toBe(true);
    expect(window.app.entries.value.map(({ id }) => id)).toEqual(['tokyo', 'london', 'new-york']);
  } finally {
    window.close();
  }
});

it('drops invalid and duplicate zones but keeps the saved order', () => {
  expect(
    restoreWorldClockPreferences({
      version: 1,
      cities: [
        { id: 'london', timezone: 'Europe/London' },
        { id: 'shanghai', timezone: 'Asia/Shanghai' },
        { id: 'duplicate', timezone: 'Europe/London' },
        { id: 'bad', timezone: 'Mars/Olympus' },
        { id: 'tokyo', timezone: 'Asia/Tokyo' },
      ],
    }),
  ).toEqual([
    { id: 'london', timezone: 'Europe/London' },
    { id: 'beijing', timezone: 'Asia/Shanghai' },
    { id: 'tokyo', timezone: 'Asia/Tokyo' },
  ]);
});

it('keeps an intentionally emptied list instead of restoring defaults', () => {
  expect(restoreWorldClockPreferences({ version: 1, cities: [] })).toEqual([]);
  expect(restoreWorldClockPreferences('broken')).toHaveLength(3);
});

it('persists additions, ordering and removals across reopen', async () => {
  const adapter = new MemoryStorageAdapter();
  const first = new ScopedStorage(adapter, scope());
  const storage = shallowRef<ScopedStorage | null>(first);
  const window = open(storage);
  await flushPromises();

  const paris = cityById('paris')!;
  expect(window.app.addCity(paris)).toBe(true);
  expect(window.app.addCity(paris)).toBe(false);
  window.app.moveCity('paris', 0);
  window.app.removeCity('london');
  await flushPromises();
  window.close();

  const saved = await first.getJson<{ version: number; cities: unknown[] }>('world-clock');
  expect(saved?.version).toBe(1);
  expect(saved?.cities).toHaveLength(3);

  const reopened = open(storage);
  try {
    await flushPromises();
    expect(reopened.app.entries.value.map(({ id }) => id)).toEqual(['paris', 'tokyo', 'new-york']);
  } finally {
    reopened.close();
  }
});

it('does not leak one account into another', async () => {
  const adapter = new MemoryStorageAdapter();
  const first = new ScopedStorage(adapter, scope('a'));
  const second = new ScopedStorage(adapter, scope('b'));
  const storage = shallowRef<ScopedStorage | null>(first);
  const window = open(storage);
  await flushPromises();
  window.app.removeCity('tokyo');
  window.app.removeCity('london');
  window.app.removeCity('new-york');
  await flushPromises();
  expect(window.app.entries.value).toEqual([]);

  storage.value = second;
  await flushPromises();
  expect(window.app.entries.value.map(({ id }) => id)).toEqual(['tokyo', 'london', 'new-york']);
  window.close();
});

it('stops at the city limit and reports a failed write', async () => {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, scope());
  const window = open(shallowRef<ScopedStorage | null>(storage));
  await flushPromises();
  for (const id of [
    'paris',
    'berlin',
    'sydney',
    'dubai',
    'chicago',
    'seoul',
    'moscow',
    'cairo',
    'lima',
    'oslo',
    'perth',
    'dublin',
    'lisbon',
    'vienna',
    'prague',
    'warsaw',
    'athens',
    'lagos',
    'manila',
    'bangkok',
    'jakarta',
  ]) {
    window.app.addCity(cityById(id)!);
  }
  expect(window.app.entries.value).toHaveLength(MAX_WORLD_CLOCK_CITIES);
  expect(window.app.full.value).toBe(true);
  expect(window.app.addCity(cityById('utc')!)).toBe(false);
  window.close();

  const failing = new ScopedStorage(new FailingStorage(), scope());
  const broken = open(shallowRef<ScopedStorage | null>(failing));
  try {
    await flushPromises();
    broken.app.addCity(cityById('paris')!);
    await flushPromises();
    expect(broken.app.saveFailed.value).toBe(true);
  } finally {
    broken.close();
  }
});
