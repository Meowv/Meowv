import { computed, inject, reactive, shallowRef, watch } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { WeatherLocationOption } from '@/domain/widget';
import { isWeatherLocationOption } from './weatherConfig';
import { type WeatherScene } from './weatherScenes';

const STORAGE_KEY = 'weather-app';
const writes = new WeakMap<ScopedStorage, Promise<void>>();
export const MAX_WEATHER_LOCATIONS = 20;

interface WeatherAppPreferences {
  version: 1;
  locations: WeatherLocationOption[];
  selectedLocationId: number | null;
  sidebarOpen: boolean;
  unit: 'C' | 'F';
}

export function createWeatherAppState() {
  return reactive({
    sidebarOpen: false,
    drawerOpen: false,
    narrow: false,
    scene: 'overcast' as WeatherScene,
    setSidebar: (_open: boolean) => {},
  });
}
export type WeatherAppState = ReturnType<typeof createWeatherAppState>;

function restorePreferences(raw: unknown): WeatherAppPreferences {
  const value = raw && typeof raw === 'object' ? (raw as Partial<WeatherAppPreferences>) : {};
  const byId = new Map<number, WeatherLocationOption>();
  if (value.version === 1 && Array.isArray(value.locations)) {
    for (const item of value.locations) {
      if (isWeatherLocationOption(item) && !byId.has(item.id)) byId.set(item.id, item);
      if (byId.size >= MAX_WEATHER_LOCATIONS) break;
    }
  }
  return {
    version: 1,
    locations: [...byId.values()],
    selectedLocationId:
      value.selectedLocationId && byId.has(value.selectedLocationId)
        ? value.selectedLocationId
        : null,
    sidebarOpen: value.sidebarOpen === true,
    unit: value.unit === 'F' ? 'F' : 'C',
  };
}

export function useWeatherAppPreferences() {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const storage = computed(() => boot?.scopeStorage.value ?? null);
  const preferences = shallowRef(restorePreferences(null));
  const ready = shallowRef(false);
  const saveFailed = shallowRef(false);

  watch(
    storage,
    async (target, _, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      ready.value = false;
      saveFailed.value = false;
      if (target) await writes.get(target);
      const stored = target ? await target.getJson<unknown>(STORAGE_KEY).catch(() => null) : null;
      if (!current) return;
      preferences.value = restorePreferences(stored);
      ready.value = true;
    },
    { immediate: true },
  );

  function update(patch: Partial<WeatherAppPreferences>): void {
    const next = { ...preferences.value, ...patch };
    preferences.value = next;
    const target = storage.value;
    if (!target) return;
    saveFailed.value = false;
    const write = (writes.get(target) ?? Promise.resolve())
      .then(() => target.setJson(STORAGE_KEY, next))
      .catch(() => {
        if (target === storage.value && preferences.value === next) saveFailed.value = true;
      });
    writes.set(target, write);
  }

  return { preferences, ready, saveFailed, update };
}
