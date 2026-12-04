import { computed, inject, shallowRef, watch, type Ref } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ApiError } from '@/core/api';
import type { WeatherPayload } from '@/core/api/types';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { RemoteState } from '@/shared/composables/useRemoteData';
import { loadWeather } from './loadWeather';
import { isRecentWeather, readWeatherCache, saveWeatherCache } from './weatherCache';

const REFRESH_MS = 30 * 60 * 1000;
type Query = readonly [city: string, language: 'zh' | 'en', unit: 'C' | 'F'];

interface WeatherResource {
  state: Ref<RemoteState<WeatherPayload>>;
  reading: Ref<WeatherPayload | undefined>;
  refresh: () => void;
  release: () => void;
  subscribers: number;
}

const byScope = new WeakMap<ScopedStorage, Map<string, WeatherResource>>();
const withoutStorage = new Map<string, WeatherResource>();

function subscribe(storage: ScopedStorage | null, query: Query): WeatherResource {
  let resources = storage ? byScope.get(storage) : withoutStorage;
  if (!resources) {
    resources = new Map();
    byScope.set(storage!, resources);
  }
  const key = JSON.stringify(query);
  const existing = resources.get(key);
  if (existing) {
    existing.subscribers++;
    return existing;
  }

  const [city, language, unit] = query;
  const state = shallowRef<RemoteState<WeatherPayload>>({ status: 'idle' });
  const reading = shallowRef<WeatherPayload>();
  const controller = new AbortController();
  const { signal } = controller;
  const cached = storage ? readWeatherCache(storage, key, unit) : undefined;
  let timer: number | undefined;
  function schedule(delay = REFRESH_MS): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(refresh, delay);
  }
  void cached?.then((previous) => {
    if (!signal.aborted && state.value.status === 'loading' && !reading.value)
      reading.value = previous;
  });

  async function refresh(): Promise<void> {
    if (signal.aborted || state.value.status === 'loading') return;
    if (reading.value && !isRecentWeather(reading.value)) reading.value = undefined;
    state.value = { status: 'loading' };
    try {
      const next = await loadWeather(city, language, unit, signal);
      if (signal.aborted) return;
      reading.value = next;
      state.value = { status: 'ready', data: next };
      if (storage) void saveWeatherCache(storage, key, next);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiError && error.code === 'weather_city_not_found') {
        reading.value = undefined;
        state.value = { status: 'error', message: 'widget.weather.cityNotFound' };
        return;
      }
      const previous = reading.value ?? (await cached);
      if (signal.aborted) return;
      if (previous && isRecentWeather(previous)) {
        const stale = { ...previous, stale: true };
        reading.value = stale;
        state.value = { status: 'ready', data: stale };
      } else {
        reading.value = undefined;
        state.value = { status: 'error', message: 'widget.weather.unavailable' };
      }
    } finally {
      if (!signal.aborted) schedule();
    }
  }

  async function start(): Promise<void> {
    const previous = await cached;
    if (signal.aborted || state.value.status !== 'idle') return;
    reading.value = previous;
    const cacheAge = Date.now() - (previous?.fetchedAt ?? 0);
    if (
      previous?.schemaVersion === 2 &&
      navigator.onLine &&
      cacheAge >= 0 &&
      cacheAge < REFRESH_MS
    ) {
      const fresh = { ...previous, stale: false };
      reading.value = fresh;
      state.value = { status: 'ready', data: fresh };
      schedule(REFRESH_MS - cacheAge);
    } else {
      void refresh();
    }
  }

  window.addEventListener('online', refresh);
  const resource: WeatherResource = {
    state,
    reading,
    refresh,
    subscribers: 1,
    release() {
      if (--resource.subscribers > 0) return;
      resources.delete(key);
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('online', refresh);
    },
  };
  resources.set(key, resource);
  if (cached) void start();
  else void refresh();
  return resource;
}

export function useWeather(query: () => Query, enabled: () => boolean) {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const resource = shallowRef<WeatherResource>();
  watch(
    [
      enabled,
      () => boot?.scopeReady.value ?? true,
      () => boot?.scopeStorage.value ?? null,
      () => query()[0],
      () => query()[1],
      () => query()[2],
    ],
    ([active, ready, storage, city, language, unit], _, onCleanup) => {
      resource.value = active && ready ? subscribe(storage, [city, language, unit]) : undefined;
      const current = resource.value;
      if (current) onCleanup(() => current.release());
    },
    { immediate: true },
  );
  return {
    reading: computed(() => resource.value?.reading.value),
    state: computed<RemoteState<WeatherPayload>>(
      () => resource.value?.state.value ?? { status: 'idle' },
    ),
    refresh: () => resource.value?.refresh(),
  };
}
