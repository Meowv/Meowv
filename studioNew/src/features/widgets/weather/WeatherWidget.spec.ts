import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ref, shallowRef } from 'vue'
import { ApiError, studioApi } from '@/core/api'
import type { WeatherPayload } from '@/core/api/types'
import WeatherWidget from './WeatherWidget.vue'
import { BOOT_RESULT_KEY } from '@/contracts/boot'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { MemoryStorageAdapter } from '@/core/storage/storage'
import { readWeatherCache, saveWeatherCache } from './weatherCache'
import { defaultT } from '@/i18n'
import { previewWeather } from './preview'
import { clearToasts, toastItems } from '@/shared/composables/useToast'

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
})

let wrapper: VueWrapper | undefined
function open(storage?: ScopedStorage) {
  return wrapper = mount(WeatherWidget, {
    props: { size: 'medium', language: 'en', t: (key) => key },
    global: storage ? { provide: { [BOOT_RESULT_KEY]: {
      scopeReady: ref(true), scopeKey: ref(0), storageError: ref(false), scopeStorage: shallowRef(storage),
    } } } : undefined,
  })
}

afterEach(() => {
  wrapper?.unmount()
  clearToasts()
  vi.restoreAllMocks()
})

it('renders zero and the high/low range in a legacy response', async () => {
  vi.spyOn(studioApi.weather, 'get').mockResolvedValue(reading())
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('0°C')
  expect(view.get('.weather-range').text()).toBe('widget.weather.highLow')
  expect(view.find('dl').exists()).toBe(false)
})

it('retains only the same city/locale/unit reading through an outage and refreshes on reconnect', async () => {
  const api = vi.spyOn(studioApi.weather, 'get').mockResolvedValueOnce(reading())
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValueOnce({ ...reading(), temperature: 2 })
    .mockRejectedValue(new ApiError('offline', 0))
  const view = open()
  await flushPromises()
  window.dispatchEvent(new Event('online'))
  await flushPromises()
  expect(view.text()).toContain('0°C')
  window.dispatchEvent(new Event('online'))
  await flushPromises()
  expect(view.text()).toContain('2°C')
  expect(view.text()).not.toContain('widget.weather.stale')
  await view.setProps({ language: 'zh', config: { widgetType: 'weather', city: '北京', unit: 'F' } })
  await flushPromises()
  expect(api).toHaveBeenLastCalledWith('北京', 'zh', 'F', expect.any(AbortSignal))
  expect(view.text()).toContain('common.retry')
  expect(toastItems.value).toHaveLength(0)
  expect(view.text()).not.toContain('2°C')
})

it('aborts an obsolete request when the language changes', async () => {
  let complete!: (data: WeatherPayload) => void
  const api = vi.spyOn(studioApi.weather, 'get')
    .mockImplementationOnce(() => new Promise((resolve) => { complete = resolve }))
    .mockResolvedValueOnce({ ...reading(), city: '武汉', condition: '晴' })
  const view = open()
  const signal = api.mock.calls[0]?.[3]
  await view.setProps({ language: 'zh', size: 'small' })
  await flushPromises()
  complete(reading())
  await flushPromises()
  expect(signal?.aborted).toBe(true)
  expect(view.text()).toContain('武汉')
  expect(view.text()).not.toContain('Wuhan')
})

it('identifies a city lookup failure and rejects a response with a mismatched unit', async () => {
  vi.spyOn(studioApi.weather, 'get')
    .mockRejectedValueOnce(new ApiError('unknown city', 404, 'weather_city_not_found'))
    .mockRejectedValueOnce(new ApiError('unknown city', 404, 'weather_city_not_found'))
    .mockResolvedValueOnce({ ...reading(), unit: 'F' })
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('widget.weather.cityNotFound')
  expect(toastItems.value).toHaveLength(0)
  await view.get('button').trigger('click')
  await flushPromises()
  expect(toastItems.value.map(({ message }) => message)).toEqual(['widget.weather · widget.weather.cityNotFound'])
  await view.get('button').trigger('click')
  await flushPromises()
  expect(toastItems.value.map(({ message }) => message)).toEqual(['widget.weather · widget.weather.unavailable'])
  expect(view.text()).not.toContain('0°F')
})

it('restores weather on a new mount when offline and keeps the reading in its account scope', async () => {
  const adapter = new MemoryStorageAdapter()
  const first = new ScopedStorage(adapter, { serverOrigin: 'https://studio.example', userId: 'a' })
  const second = new ScopedStorage(adapter, { ...first.scope, userId: 'b' })
  vi.spyOn(studioApi.weather, 'get').mockResolvedValueOnce(reading())
    .mockRejectedValue(new ApiError('offline', 0))
  open(first)
  await flushPromises()
  wrapper?.unmount()

  const offline = open(first)
  await flushPromises()
  expect(offline.text()).toContain('0°C')
  offline.unmount()

  const other = open(second)
  await flushPromises()
  expect(other.text()).toContain('common.retry')
  expect(other.text()).not.toContain('Wuhan')
})

it('bounds concurrent cache writes and ignores expired, malformed, and out-of-order readings', async () => {
  const storage = new ScopedStorage(new MemoryStorageAdapter(), { serverOrigin: 'https://studio.example', userId: null })
  const now = Date.now()
  await storage.setJson('weather-readings', { expired: { ...reading(), updatedAt: now - 7 * 60 * 60 * 1000 }, corrupt: null })
  await Promise.all(Array.from({ length: 20 }, (_, index) =>
    saveWeatherCache(storage, 'city-' + index, { ...reading(), updatedAt: now - 100 + index })))
  await saveWeatherCache(storage, 'city-19', { ...reading(), temperature: 99, updatedAt: now - 200 })
  expect(await readWeatherCache(storage, 'city-19', 'C')).toMatchObject({ temperature: 0, stale: true })
  expect(await readWeatherCache(storage, 'city-19', 'F')).toBeUndefined()
  expect(await readWeatherCache(storage, 'city-0', 'C')).toBeUndefined()
  expect(Object.keys((await storage.getJson('weather-readings-v2')) ?? {})).toHaveLength(16)
})

it('renders each of the six forecast layouts from local samples without issuing requests', async () => {
  const api = vi.spyOn(studioApi.weather, 'get');
  const data = previewWeather(defaultT);
  for (const [variant, size, hours, days] of [
    ['weather', 'medium', 0, 0],
    ['weather', 'large', 6, 0],
    ['weather', 'xlarge', 6, 4],
    ['weather', 'tall', 6, 9],
    ['weatherDetails', 'medium', 0, 0],
    ['weatherDaily', 'medium', 0, 4],
  ] as const) {
    const view = mount(WeatherWidget, {
      props: { size, variant, language: 'zh', t: defaultT, previewData: data },
    });
    expect(view.findAll('[data-weather-hours] li')).toHaveLength(hours);
    expect(view.findAll('[data-weather-days] li')).toHaveLength(days);
    expect(view.findAll('.weather-track')).toHaveLength(variant === 'weather' ? days : 0);
    if (variant === 'weatherDetails') {
      expect(view.get('dl').text()).toContain('AQI · US');
      expect(view.get('dl').text()).toContain('42');
    }
    view.unmount();
  }
  expect(api).not.toHaveBeenCalled();
});

it('shares one request and reconnect refresh while any matching card is subscribed', async () => {
  const api = vi.spyOn(studioApi.weather, 'get')
    .mockResolvedValueOnce(reading())
    .mockResolvedValueOnce({ ...reading(), temperature: 4 });
  const first = open();
  const second = mount(WeatherWidget, { props: {
    size: 'medium', variant: 'weatherDaily', language: 'en', t: defaultT,
  } });
  try {
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(1);
    expect(second.text()).toContain('0°C');
    first.unmount();
    window.dispatchEvent(new Event('online'));
    await flushPromises();
    expect(api).toHaveBeenCalledTimes(2);
    expect(second.text()).toContain('4°C');
  } finally {
    second.unmount();
  }
  window.dispatchEvent(new Event('online'));
  expect(api).toHaveBeenCalledTimes(2);
});
