import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, meowvOSApi } from '@/core/api';
import type { WeatherPayload } from '@/core/api/types';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import { clearToasts } from '@/shared/composables/useToast';
import type { WidgetConfigSaveState } from '../contract';
import WidgetConfigPanel from './WidgetConfigPanel.vue';

let view: VueWrapper | undefined;
let saveState: WidgetConfigSaveState;
function open(type: WidgetType, config?: WidgetConfig, timeZone?: string) {
  saveState = { canSave: true, validating: false, saving: false };
  return (view = mount(WidgetConfigPanel, {
    props: {
      item: { id: 'test', title: '', type: 'widget', widgetType: type, widgetConfig: config },
      language: 'zh',
      timeZone,
      t: (key) => key,
      saveState,
    },
  }));
}
function save() {
  saveState.save?.();
}
/** 全量并行时挂载会变慢，给异步编辑器留出足够的等待时间。 */
const waitFor = <T>(check: () => T | Promise<T>) => vi.waitFor(check, { timeout: 5000 });

afterEach(() => {
  view?.unmount();
  clearToasts();
  vi.restoreAllMocks();
});

it('starts unconfigured, previews a countdown draft and saves a valid instant in the effective timezone', async () => {
  const wrapper = open('countdown', undefined, 'Asia/Shanghai');
  const date = await waitFor(() => wrapper.get<HTMLInputElement>('input[name="targetDate"]'));
  const time = wrapper.get('input[name="targetTime"]');
  expect(date.element.value).toBe('');
  expect(saveState.canSave).toBe(false);
  await save();
  expect(wrapper.emitted('save')).toBeUndefined();
  expect(date.attributes('aria-invalid')).toBe('true');

  const name = wrapper.get<HTMLInputElement>('input[name="eventName"]');
  await name.setValue('😀'.repeat(41));
  expect(name.element.value).toBe('😀'.repeat(40));
  await name.setValue('  Release  ');
  expect(wrapper.get('.countdown-title').text()).toBe('Release');
  await date.setValue('2030-03-01');
  await time.setValue('24:00');
  expect(saveState.canSave).toBe(false);
  await time.setValue('13:30');
  expect(saveState.canSave).toBe(true);
  await save();
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'countdown',
        eventName: 'Release',
        targetDate: '2030-03-01T05:30:00.000Z',
      },
    ],
  ]);
});

it('reformats the saved time when the timezone changes without changing its instant', async () => {
  const targetDate = '2026-11-01T06:30:34.000Z';
  const wrapper = open(
    'countdown',
    { widgetType: 'countdown', targetDate, eventName: '' },
    'America/New_York',
  );
  const time = await waitFor(() => wrapper.get<HTMLInputElement>('input[name="targetTime"]'));
  expect(time.element.value).toBe('01:30');
  await wrapper.setProps({ timeZone: 'Asia/Shanghai' });
  expect(time.element.value).toBe('14:30');
  await save();
  expect(wrapper.emitted('save')?.[0]?.[1]).toMatchObject({ targetDate });
});

it('saves only the chosen, verified city and keeps its coordinates and unit', async () => {
  const france = {
    id: 1,
    name: 'Paris',
    admin1: 'Île-de-France',
    country: 'France',
    latitude: 48.85,
    longitude: 2.35,
  };
  const texas = {
    id: 2,
    name: 'Paris',
    admin1: 'Texas',
    country: 'United States',
    latitude: 33.66,
    longitude: -95.56,
  };
  const search = vi
    .spyOn(meowvOSApi.weather, 'searchLocations')
    .mockResolvedValueOnce({ items: [] })
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValue({ items: [france, texas] });
  let confirm!: (data: WeatherPayload) => void;
  const forecast = vi.spyOn(meowvOSApi.weather, 'get').mockImplementation(
    () =>
      new Promise((resolve) => {
        confirm = resolve;
      }),
  );
  const wrapper = open('weather', { widgetType: 'weather', city: 'Old city', unit: 'F' });

  const picker = await waitFor(() => wrapper.get('input[type="search"]'));
  await waitFor(() => expect(wrapper.text()).toContain('widget.weather.noLocations'));
  expect(saveState.canSave).toBe(false);
  save();
  expect(wrapper.emitted('save')).toBeUndefined();

  await picker.setValue('Paris');
  await waitFor(() => expect(wrapper.text()).toContain('widget.weather.searchFailed'));
  await wrapper.get('.weather-picker-status button').trigger('click');
  await waitFor(() => expect(wrapper.text()).toContain('Texas'));
  expect(wrapper.text()).toContain('Île-de-France');
  await wrapper.findAll('.weather-picker-option')[1]!.trigger('click');
  expect(saveState.validating).toBe(true);
  save();
  expect(wrapper.emitted('save')).toBeUndefined();
  expect(forecast).toHaveBeenCalledExactlyOnceWith(texas, 'zh', 'C', expect.any(AbortSignal));

  confirm({
    city: texas.name,
    temperature: 21,
    unit: 'C',
    condition: 'Clear',
    icon: 'clear-day',
    updatedAt: Date.now(),
    stale: false,
    location: { ...texas, timezone: 'America/Chicago', utcOffsetSeconds: -21600, source: 'manual' },
  });
  await waitFor(() => expect(saveState.canSave).toBe(true));
  expect(wrapper.find('.weather-unit-control').exists()).toBe(false);
  save();
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'weather',
        locationMode: 'manual',
        city: 'Paris',
        unit: 'F',
        location: texas,
      },
    ],
  ]);
  expect(forecast).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenLastCalledWith('Paris', 'zh', expect.any(AbortSignal));
});

it('keeps the saved unit without a request and preserves it when saving automatic mode', async () => {
  const location = { id: 1, name: '武汉', latitude: 30.58, longitude: 114.27 };
  const forecast = vi
    .spyOn(meowvOSApi.weather, 'get')
    .mockRejectedValue(new ApiError('offline', 0));
  const wrapper = open('weatherDetails', {
    widgetType: 'weatherDetails',
    locationMode: 'manual',
    city: location.name,
    location,
    unit: 'F',
  });
  await waitFor(() => expect(wrapper.text()).toContain(location.name));
  expect(wrapper.find('.weather-unit-control').exists()).toBe(false);
  save();
  expect(forecast).not.toHaveBeenCalled();
  expect(wrapper.emitted('save')?.[0]?.[1]).toMatchObject({ unit: 'F', location });
  await wrapper.get('.weather-setting-row button, button.weather-setting-row').trigger('click');
  save();
  expect(wrapper.emitted('save')?.[1]?.[1]).toEqual({
    widgetType: 'weatherDetails',
    locationMode: 'auto',
    unit: 'F',
    city: '',
  });
});

it('saves a clock zone found by its city alias', async () => {
  const wrapper = open('clock');
  const trigger = await waitFor(() => wrapper.get('#clock-zone'));
  expect(wrapper.findAll('[role=option]').length).toBeGreaterThan(5);
  await trigger.setValue('peking');
  await wrapper.get('[role="option"]').trigger('click');
  save();
  expect(wrapper.emitted('save')?.[0]).toEqual([
    'test',
    { widgetType: 'clock', timezone: 'Asia/Shanghai' },
  ]);
});

it('saves the chosen countdown size alongside its personalized settings', async () => {
  const wrapper = open('countdown', undefined, 'UTC');
  await waitFor(() => wrapper.get('input[name="targetDate"]'));
  const press = (text: string) =>
    wrapper
      .findAll('button')
      .find((b) => b.text() === text)!
      .trigger('click');
  await wrapper.get('input[type=checkbox]').setValue(true);
  await wrapper.get('input[name=targetDate]').setValue('2030-03-01');
  await wrapper.get('input[name=message]').setValue('出发');
  await press('widget.countdown.monthly');
  await press('widget.countdown.look');
  await press('widget.countdown.ring');
  await press('widget.countdown.mini');
  expect(wrapper.emitted('save')).toBeUndefined();
  await press('✈️');
  await wrapper.get('[aria-label="widget.countdown.ocean"]').trigger('click');
  expect(wrapper.find('.mini .progress-ring').exists()).toBe(true);
  expect(wrapper.get('.countdown-status').text()).toBe('出发');
  expect(wrapper.find('.countdown-time').exists()).toBe(false);
  await saveState.save?.();
  expect(wrapper.emitted('save')?.[0]?.[2]).toBe('mini');
  expect(wrapper.emitted('save')?.[0]?.[1]).toEqual({
    widgetType: 'countdown',
    eventName: '',
    targetDate: '2030-03-01T00:00:00.000Z',
    appearance: 'ring',
    repeat: 'monthly',
    emoji: '✈️',
    message: '出发',
    background: 'ocean',
    countMode: 'calendar',
    startedAt: expect.any(String),
  });
});
