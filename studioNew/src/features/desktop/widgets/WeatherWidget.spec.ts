import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, studioApi } from '@/core/api'
import type { WeatherPayload } from '@/core/api/types'
import WeatherWidget from './WeatherWidget.vue'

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
function open() {
  return wrapper = mount(WeatherWidget, { props: { size: 'medium', language: 'en', t: (key) => key } })
}

afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
})

it('renders a zero temperature, actual wind units, and the low/high range', async () => {
  vi.spyOn(studioApi.weather, 'get').mockResolvedValue(reading())
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('0°C')
  expect(view.text()).toContain('2.4 m/s')
  expect(view.text()).toContain('-3°–5°')
  expect(view.get('time').attributes('datetime')).toBeTruthy()
  expect(view.get('a').text()).toBe('Open-Meteo')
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
  expect(view.text()).toContain('widget.weather.stale')
  window.dispatchEvent(new Event('online'))
  await flushPromises()
  expect(view.text()).toContain('2°C')
  expect(view.text()).not.toContain('widget.weather.stale')
  await view.setProps({ language: 'zh', config: { widgetType: 'weather', city: '北京', unit: 'F' } })
  await flushPromises()
  expect(api).toHaveBeenLastCalledWith('北京', 'zh', 'F', expect.any(AbortSignal))
  expect(view.text()).toContain('widget.weather.unavailable')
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
    .mockResolvedValueOnce({ ...reading(), unit: 'F' })
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('widget.weather.cityNotFound')
  await view.get('button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('widget.weather.unavailable')
  expect(view.text()).not.toContain('0°F')
})
