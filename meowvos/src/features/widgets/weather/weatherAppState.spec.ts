import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, ref, shallowRef } from 'vue';
import { expect, it } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { useWeatherAppPreferences } from './weatherAppState';

const shanghai = { id: 1, name: '上海', latitude: 31.23, longitude: 121.47 };
const beijing = { id: 2, name: '北京', latitude: 39.9, longitude: 116.4 };

function open(scopeStorage: ReturnType<typeof shallowRef<ScopedStorage | null>>) {
  let app!: ReturnType<typeof useWeatherAppPreferences>;
  const component = defineComponent({
    setup() {
      app = useWeatherAppPreferences();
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

it('restores order and selection across reopen without leaking them into another account', async () => {
  const adapter = new MemoryStorageAdapter();
  const first = new ScopedStorage(adapter, {
    serverOrigin: 'https://meowv-os.example',
    userId: 'a',
  });
  const second = new ScopedStorage(adapter, { ...first.scope, userId: 'b' });
  const storage = shallowRef<ScopedStorage | null>(first);
  const window = open(storage);
  await flushPromises();
  window.app.update({ locations: [beijing, shanghai], selectedLocationId: 1 });
  window.app.update({ unit: 'F', sidebarOpen: true });
  window.close();

  const reopened = open(storage);
  try {
    await flushPromises();
    expect(reopened.app.preferences.value).toMatchObject({
      locations: [beijing, shanghai],
      selectedLocationId: 1,
      sidebarOpen: true,
      unit: 'F',
    });
    storage.value = second;
    await flushPromises();
    expect(reopened.app.preferences.value).toMatchObject({
      locations: [],
      selectedLocationId: null,
      sidebarOpen: false,
      unit: 'C',
    });
  } finally {
    reopened.close();
  }
});

it('discards corrupt and duplicate locations and corrects an invalid selection', async () => {
  const scope = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://meowv-os.example',
    userId: null,
  });
  await scope.setJson('weather-app', {
    version: 1,
    locations: [shanghai, { ...shanghai, name: 'duplicate' }, { id: 9, latitude: 300 }, beijing],
    selectedLocationId: 9,
  });
  const window = open(shallowRef<ScopedStorage | null>(scope));
  try {
    await flushPromises();
    expect(window.app.preferences.value.locations).toEqual([shanghai, beijing]);
    expect(window.app.preferences.value.selectedLocationId).toBeNull();
  } finally {
    window.close();
  }
});
