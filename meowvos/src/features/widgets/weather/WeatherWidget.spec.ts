import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { nextTick, ref, shallowRef } from 'vue';
import { ApiError, meowvOSApi } from '@/core/api';
import type { WeatherPayload } from '@/core/api/types';
import WeatherWidget from './WeatherWidget.vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { readWeatherCache, saveWeatherCache } from './weatherCache';
import { defaultT } from '@/i18n';
import { previewWeather } from './preview';
import { clearToasts, toastItems } from '@/shared/composables/useToast';

const reading = (): WeatherPayload => ({
  city: 'Wuhan',
  temperature: 0,
  unit: 'C',
  condition: 'Clear',
  icon: '🌙',
  humidity: 64,
  windSpeed: 2.4,
  feelsLike: -2,
  low: -3,
  high: 5,
  updatedAt: Date.now(),
  stale: false,
});

let wrapper: VueWrapper | undefined;
function open(storage?: ScopedStorage) {
  return (wrapper = mount(WeatherWidget, {
    props: { size: 'medium', language: 'en', t: (key) => key },
    global: storage
      ? {
          provide: {
            [BOOT_RESULT_KEY]: {
              scopeReady: ref(true),
              scopeKey: ref(0),
              storageError: ref(false),
              scopeStorage: shallowRef(storage),
            },
          },
        }
      : undefined,
  }));
}

afterEach(() => {
  wrapper?.unmount();
  clearToasts();
  vi.restoreAllMocks();
});

it('renders zero and the high/low range in a response', async () => {
  vi.spyOn(meowvOSApi.weather, 'get').mockResolvedValue(reading());
  const view = open();
  await flushPromises();
  expect(view.text()).toContain('0°C');
  expect(view.get('.weather-range').attributes('title')).toBe('widget.weather.highLow');
  expect(view.findAll('dl dd')).toHaveLength(2);
});

it('shows only the city name on cards using the fallback location', async () => {
  const { location } = previewWeather(defaultT);
  vi.spyOn(meowvOSApi.weather, 'get').mockResolvedValue({
    ...reading(),
    city: '武汉',
    location: { ...location!, name: '武汉', source: 'fallback' },
  });
  const view = open();
  await view.setProps({ t: defaultT });
  await flushPromises();
  expect(view.get('.weather-location').text()).toBe('武汉');
  expect(view.get('.weather-location').attributes('title')).toBe('武汉');
});

it('retains only the same city and locale reading through an outage and refreshes on reconnect', async () => {
  const api = vi
    .spyOn(meowvOSApi.weather, 'get')
    .mockResolvedValueOnce(reading())
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValueOnce({ ...reading(), temperature: 2 })
    .mockRejectedValue(new ApiError('offline', 0));
  const view = open();
  await flushPromises();
  window.dispatchEvent(new Event('online'));
  await flushPromises();
  expect(view.text()).toContain('0°C');
  window.dispatchEvent(new Event('online'));
  await flushPromises();
  expect(view.text()).toContain('2°C');
  expect(view.text()).not.toContain('widget.weather.stale');
  await view.setProps({
    language: 'zh',
    config: { widgetType: 'weather', city: '北京', unit: 'F' },
  });
  await flushPromises();
  expect(api).toHaveBeenLastCalledWith('北京', 'zh', 'C', expect.any(AbortSignal));
  expect(view.text()).toContain('common.retry');
  expect(toastItems.value).toHaveLength(0);
  expect(view.text()).not.toContain('2°C');
});

it('automatically loads the forecast after a transient error on first open', async () => {
  vi.useFakeTimers();
  try {
    const api = vi
      .spyOn(meowvOSApi.weather, 'get')
      .mockRejectedValueOnce(new ApiError('unavailable', 502, 'weather_unavailable'))
      .mockResolvedValueOnce(reading());
    const view = open();
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(1);
    expect(view.text()).not.toContain('common.retry');
    await vi.advanceTimersByTimeAsync(1000);
    expect(api).toHaveBeenCalledTimes(2);
    expect(view.text()).toContain('0°C');
  } finally {
    wrapper?.unmount();
    vi.useRealTimers();
  }
});

it('shows retry after the short recovery attempts and cancels polling when closed', async () => {
  vi.useFakeTimers();
  try {
    const api = vi
      .spyOn(meowvOSApi.weather, 'get')
      .mockRejectedValue(new ApiError('unavailable', 502, 'weather_unavailable'));
    const view = open();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(4000);
    expect(api).toHaveBeenCalledTimes(3);
    expect(view.text()).toContain('common.retry');
    view.unmount();
    wrapper = undefined;
    await vi.advanceTimersByTimeAsync(61_000);
    expect(api).toHaveBeenCalledTimes(3);
  } finally {
    wrapper?.unmount();
    vi.useRealTimers();
  }
});

it('aborts an obsolete request when the language changes', async () => {
  let complete!: (data: WeatherPayload) => void;
  const api = vi
    .spyOn(meowvOSApi.weather, 'get')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValueOnce({ ...reading(), city: '武汉', condition: '晴' });
  const view = open();
  const signal = api.mock.calls[0]?.[3];
  await view.setProps({ language: 'zh', size: 'small' });
  await flushPromises();
  complete(reading());
  await flushPromises();
  expect(signal?.aborted).toBe(true);
  expect(view.text()).toContain('武汉');
  expect(view.text()).not.toContain('Wuhan');
});

it('identifies a city lookup failure and rejects a response with a mismatched unit', async () => {
  vi.spyOn(meowvOSApi.weather, 'get')
    .mockRejectedValueOnce(new ApiError('unknown city', 404, 'weather_city_not_found'))
    .mockRejectedValueOnce(new ApiError('unknown city', 404, 'weather_city_not_found'))
    .mockResolvedValueOnce({ ...reading(), unit: 'F' });
  const view = open();
  await flushPromises();
  expect(view.text()).toContain('widget.weather.cityNotFound');
  expect(toastItems.value).toHaveLength(0);
  await view.get('button').trigger('click');
  await flushPromises();
  expect(toastItems.value.map(({ message }) => message)).toEqual([
    'widget.weather · widget.weather.cityNotFound',
  ]);
  await view.get('button').trigger('click');
  await flushPromises();
  expect(toastItems.value.map(({ message }) => message)).toEqual([
    'widget.weather · widget.weather.unavailable',
  ]);
  expect(view.text()).not.toContain('0°F');
});

it('restores weather on a new mount when offline and keeps the reading in its account scope', async () => {
  const adapter = new MemoryStorageAdapter();
  const first = new ScopedStorage(adapter, {
    serverOrigin: 'https://meowv-os.example',
    userId: 'a',
  });
  const second = new ScopedStorage(adapter, { ...first.scope, userId: 'b' });
  vi.spyOn(meowvOSApi.weather, 'get')
    .mockResolvedValueOnce(reading())
    .mockRejectedValue(new ApiError('offline', 0));
  open(first);
  await flushPromises();
  wrapper?.unmount();

  const offline = open(first);
  await flushPromises();
  expect(offline.text()).toContain('0°C');
  offline.unmount();

  const other = open(second);
  await flushPromises();
  expect(other.text()).toContain('common.retry');
  expect(other.text()).not.toContain('Wuhan');
});

it('bounds concurrent cache writes and ignores expired, malformed, and out-of-order readings', async () => {
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://meowv-os.example',
    userId: null,
  });
  const now = Date.now();
  await storage.setJson('weather-readings-v2', {
    expired: { ...reading(), updatedAt: now - 7 * 60 * 60 * 1000 },
    corrupt: null,
  });
  await Promise.all(
    Array.from({ length: 36 }, (_, index) =>
      saveWeatherCache(storage, 'city-' + index, { ...reading(), updatedAt: now - 100 + index }),
    ),
  );
  await saveWeatherCache(storage, 'city-35', {
    ...reading(),
    temperature: 99,
    updatedAt: now - 200,
  });
  expect(await readWeatherCache(storage, 'city-35', 'C')).toMatchObject({
    temperature: 0,
    stale: true,
  });
  expect(await readWeatherCache(storage, 'city-35', 'F')).toBeUndefined();
  expect(await readWeatherCache(storage, 'city-0', 'C')).toBeUndefined();
  expect(Object.keys((await storage.getJson('weather-readings-v2')) ?? {})).toHaveLength(32);
});

it('renders each of the seven weather layouts from local samples without issuing requests', async () => {
  const api = vi.spyOn(meowvOSApi.weather, 'get');
  const data = previewWeather(defaultT);
  for (const [variant, size, hours, days] of [
    ['weather', 'small', 0, 0],
    ['weather', 'medium', 0, 0],
    ['weather', 'large', 7, 3],
    ['weather', 'xlarge', 7, 6],
    ['weather', 'tall', 5, 10],
    ['weatherDetails', 'medium', 0, 0],
    ['weatherDaily', 'medium', 0, 5],
  ] as const) {
    const view = mount(WeatherWidget, {
      props: { size, variant, language: 'zh', t: defaultT, previewData: data },
    });
    expect(view.findAll('[data-weather-hours] li')).toHaveLength(hours);
    expect(view.findAll('[data-weather-days] li')).toHaveLength(days);
    expect(view.findAll('.weather-track')).toHaveLength(days);
    if (variant === 'weatherDetails') {
      expect(view.get('dl').text()).toContain('US AQI');
      expect(view.get('dl').text()).toContain('42');
    }
    view.unmount();
  }
  expect(api).not.toHaveBeenCalled();
});

it('shares one request and reconnect refresh while any matching card is subscribed', async () => {
  const api = vi
    .spyOn(meowvOSApi.weather, 'get')
    .mockResolvedValueOnce(reading())
    .mockResolvedValueOnce({ ...reading(), temperature: 4 });
  const first = open();
  const second = mount(WeatherWidget, {
    props: {
      size: 'medium',
      variant: 'weatherDetails',
      language: 'en',
      t: defaultT,
      config: { widgetType: 'weatherDetails', unit: 'F' },
    },
  });
  try {
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(1);
    expect(second.text()).toContain('32°F');
    first.unmount();
    window.dispatchEvent(new Event('online'));
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(2);
    expect(second.text()).toContain('39°F');
  } finally {
    second.unmount();
  }
  window.dispatchEvent(new Event('online'));
  expect(api).toHaveBeenCalledTimes(2);
});

it('keeps the observation timestamp visible and skips expired hours in a cached forecast', async () => {
  const now = Date.now();
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://meowv-os.example',
    userId: null,
  });
  await saveWeatherCache(storage, JSON.stringify(['', 'en']), {
    ...reading(),
    schemaVersion: 2,
    fetchedAt: now,
    updatedAt: now - 90 * 60_000,
    hourly: [
      { time: now - 5000, temperature: 38 },
      { time: now + 60_000, temperature: 10 },
    ],
  });
  const api = vi.spyOn(meowvOSApi.weather, 'get').mockRejectedValue(new ApiError('offline', 0));
  const view = open(storage);
  await view.setProps({
    size: 'large',
    t: defaultT,
    config: { widgetType: 'weather', unit: 'F' },
  });
  await flushPromises();
  expect(api).toHaveBeenCalledOnce();
  expect(view.text()).toContain('32°F');
  expect(view.text()).toContain('数据时间');
  expect(view.get('[data-weather-hours]').text()).toContain('50°');
  expect(view.get('[data-weather-hours]').text()).not.toContain('100°');
  expect(view.get('[data-weather-hours]').text()).not.toContain('现在');
});

it('selects the tall forecast length from the available space and labels the resulting count', async () => {
  type Resize = (entries: Pick<ResizeObserverEntry, 'target' | 'contentRect'>[]) => void;
  let resize!: Resize;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: Resize) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const view = mount(WeatherWidget, {
    props: { size: 'tall', language: 'zh', t: defaultT, previewData: previewWeather(defaultT) },
  });
  try {
    await nextTick();
    const updateSize = async (width: number, height: number) => {
      resize([
        { target: view.element, contentRect: new DOMRect(0, 0, width, 0) },
        {
          target: view.get('.weather-outlook-list').element,
          contentRect: new DOMRect(0, 0, 0, height),
        },
      ]);
      await nextTick();
    };
    await updateSize(208, 162);
    expect(view.findAll('[data-weather-days] li')).toHaveLength(8);
    expect(view.text()).toContain('8 日天气预报');
    await updateSize(208, 200);
    expect(view.findAll('[data-weather-days] li')).toHaveLength(10);
    expect(view.text()).toContain('10 日天气预报');
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});
