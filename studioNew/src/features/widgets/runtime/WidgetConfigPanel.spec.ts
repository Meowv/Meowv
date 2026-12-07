import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, studioApi } from '@/core/api';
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

afterEach(() => {
  view?.unmount();
  clearToasts();
  vi.restoreAllMocks();
});

it('starts unconfigured, previews a countdown draft and saves a valid instant in the effective timezone', async () => {
  const wrapper = open('countdown', undefined, 'Asia/Shanghai');
  const date = await vi.waitFor(() => wrapper.get<HTMLInputElement>('input[name="targetDate"]'));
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
  const time = await vi.waitFor(() => wrapper.get<HTMLInputElement>('input[name="targetTime"]'));
  expect(time.element.value).toBe('01:30');
  await wrapper.setProps({ timeZone: 'Asia/Shanghai' });
  expect(time.element.value).toBe('14:30');
  await save();
  expect(wrapper.emitted('save')?.[0]?.[1]).toMatchObject({ targetDate });
});

it('normalizes sticky note length by Unicode code point and saves the chosen color', async () => {
  const wrapper = open('stickyNote');
  await wrapper.get('textarea').setValue('😀'.repeat(1001));
  await wrapper.get('[aria-label="widget.stickyNote.color.blue"]').trigger('click');
  await save();
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'stickyNote',
        content: '😀'.repeat(1000),
        color: 'blue',
      },
    ],
  ]);
});

it('saves only the chosen, verified city and keeps its coordinates when the unit changes', async () => {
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
    .spyOn(studioApi.weather, 'searchLocations')
    .mockResolvedValueOnce({ items: [] })
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValue({ items: [france, texas] });
  let confirm!: (data: WeatherPayload) => void;
  const forecast = vi.spyOn(studioApi.weather, 'get').mockImplementation(
    () =>
      new Promise((resolve) => {
        confirm = resolve;
      }),
  );
  const wrapper = open('weather', { widgetType: 'weather', city: 'Old city', unit: 'C' });

  const picker = await vi.waitFor(() => wrapper.get('input[type="search"]'));
  await vi.waitFor(() => expect(wrapper.text()).toContain('widget.weather.noLocations'));
  expect(saveState.canSave).toBe(false);
  save();
  expect(wrapper.emitted('save')).toBeUndefined();

  await picker.setValue('Paris');
  await vi.waitFor(() => expect(wrapper.text()).toContain('widget.weather.searchFailed'));
  await wrapper.get('.weather-picker-status button').trigger('click');
  await vi.waitFor(() => expect(wrapper.text()).toContain('Texas'));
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
  await vi.waitFor(() => expect(saveState.canSave).toBe(true));
  await wrapper.get('[aria-label="widget.weather.fahrenheit"]').trigger('click');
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

it('allows unit changes for a saved location without a request and discards it when saving automatic mode', async () => {
  const location = { id: 1, name: '武汉', latitude: 30.58, longitude: 114.27 };
  const forecast = vi.spyOn(studioApi.weather, 'get').mockRejectedValue(new ApiError('offline', 0));
  const wrapper = open('weatherDetails', {
    widgetType: 'weatherDetails',
    locationMode: 'manual',
    city: location.name,
    location,
  });
  await vi.waitFor(() => expect(wrapper.text()).toContain(location.name));
  await wrapper.get('[aria-label="widget.weather.fahrenheit"]').trigger('click');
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
