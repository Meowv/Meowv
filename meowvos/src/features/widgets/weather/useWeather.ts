import { computed, inject, shallowRef, watch, type Ref } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ApiError } from '@/core/api';
import type { WeatherPayload } from '@/core/api/types';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { RemoteState } from '@/shared/composables/useRemoteData';
import type { WeatherLocationOption } from '@/domain/widget';
import { loadWeather } from './loadWeather';
import { isRecentWeather, readCelsiusWeatherCache, saveWeatherCache } from './weatherCache';

const REFRESH_MS = 30 * 60 * 1000;
const FAILURE_REFRESH_MS = 60_000;
const RETRY_DELAYS = [1000, 3000];
const MAX_OBSERVATION_AGE_MS = 60 * 60 * 1000;

type Query = readonly [location: string | WeatherLocationOption, language: 'zh' | 'en'];

export function weatherQueryKey([location, language]: Query): string {
  return typeof location === 'string'
    ? JSON.stringify([location, language, 'C']) // Retain existing Celsius caches.
    : JSON.stringify([location.id, location.latitude, location.longitude, language]);
}

function markAge(reading: WeatherPayload): WeatherPayload {
  return Date.now() - reading.updatedAt >= MAX_OBSERVATION_AGE_MS
    ? { ...reading, stale: true }
    : reading;
}

function isTemporaryFailure(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.code === 'weather_invalid_response') return false;
  return error.code === 'network_error' || error.code === 'timeout' ||
    error.status === 502 || error.status === 503 || error.status === 504;
}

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
  const key = weatherQueryKey(query);
  const existing = resources.get(key);
  if (existing) {
    existing.subscribers++;
    return existing;
  }

  const [location, language] = query;
  const state = shallowRef<RemoteState<WeatherPayload>>({ status: 'idle' });
  const reading = shallowRef<WeatherPayload>();
  const controller = new AbortController();
  const { signal } = controller;
  const legacyFahrenheitKey = typeof location === 'string' ? JSON.stringify([location, language, 'F']) : undefined;
  const cached = storage ? readCelsiusWeatherCache(storage, key, legacyFahrenheitKey) : undefined;
  let timer: number | undefined;
  let fetching = false;
  let retryCount = 0;
  function schedule(delay = REFRESH_MS): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { void refresh(); }, delay);
  }
  void cached?.then((previous) => {
    if (!signal.aborted && state.value.status === 'loading' && !reading.value)
      reading.value = previous;
  });

  async function refresh(): Promise<void> {
    if (signal.aborted || fetching) return;
    window.clearTimeout(timer);
    fetching = true;
    let nextDelay = REFRESH_MS;
    if (reading.value && !isRecentWeather(reading.value)) reading.value = undefined;
    state.value = { status: 'loading' };
    try {
      const next = await loadWeather(location, language, signal);
      if (signal.aborted) return;
      retryCount = 0;
      const viewed = markAge(next);
      reading.value = viewed;
      state.value = { status: 'ready', data: viewed };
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
      const temporary = isTemporaryFailure(error);
      const retryDelay = temporary && navigator.onLine ? RETRY_DELAYS[retryCount] : undefined;
      if (retryDelay !== undefined) retryCount++;
      if (temporary && navigator.onLine) nextDelay = retryDelay ?? FAILURE_REFRESH_MS;
      if (previous && isRecentWeather(previous)) {
        const stale = { ...previous, stale: true };
        reading.value = stale;
        state.value = { status: 'ready', data: stale };
      } else if (retryDelay === undefined) {
        reading.value = undefined;
        state.value = { status: 'error', message: 'widget.weather.unavailable' };
      }
    } finally {
      fetching = false;
      if (!signal.aborted) schedule(nextDelay);
    }
  }

  function retryNow(): void {
    if (fetching) return;
    retryCount = 0;
    void refresh();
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
      cacheAge < REFRESH_MS &&
      Date.now() - previous.updatedAt < MAX_OBSERVATION_AGE_MS
    ) {
      const fresh = { ...previous, stale: false };
      reading.value = fresh;
      state.value = { status: 'ready', data: fresh };
      schedule(REFRESH_MS - cacheAge);
    } else {
      void refresh();
    }
  }

  window.addEventListener('online', retryNow);
  const resource: WeatherResource = {
    state,
    reading,
    refresh: retryNow,
    subscribers: 1,
    release() {
      if (--resource.subscribers > 0) return;
      resources.delete(key);
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('online', retryNow);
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
      () => weatherQueryKey(query()),
    ],
    ([active, ready, storage], _, onCleanup) => {
      resource.value = active && ready ? subscribe(storage, query()) : undefined;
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
