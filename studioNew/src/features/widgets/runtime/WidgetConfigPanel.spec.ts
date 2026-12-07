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
function open(type: WidgetType, config?: WidgetConfig) {
  saveState = { canSave: true, validating: false, saving: false };
  return (view = mount(WidgetConfigPanel, {
    props: {
      item: { id: 'test', title: '', type: 'widget', widgetType: type, widgetConfig: config },
      language: 'zh',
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

it('validates the countdown date using its definition and saves the schema values', async () => {
  const wrapper = open('countdown');
  const date = wrapper.get('#field-targetDate');
  await date.setValue('');
  await save();
  expect(wrapper.emitted('save')).toBeUndefined();
  expect(date.attributes('aria-invalid')).toBe('true');

  await wrapper.get('#field-eventName').setValue('Release');
  await date.setValue('2030-03-01T13:30');
  await save();
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'countdown',
        eventName: 'Release',
        targetDate: new Date(2030, 2, 1, 13, 30).toISOString(),
      },
    ],
  ]);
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

it('loads the clock editor and saves the selected time zone', async () => {
  const wrapper = open('clock');
  const picker = await vi.waitFor(() => wrapper.get('#field-timezone'));
  await picker.trigger('click');
  const zone =
    wrapper.findAll('[role="option"]').find((option) => option.text().includes('上海')) ??
    wrapper.findAll('[role="option"]').find((option) => option.text().includes('Shanghai'));
  expect(zone).toBeDefined();
  await zone!.trigger('click');
  await save();
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'clock',
        timezone: 'Asia/Shanghai',
      },
    ],
  ]);
});

it('saves only the chosen, verified city and keeps its coordinates when the unit changes', async () => {
  const france = { id: 1, name: 'Paris', admin1: 'Île-de-France', country: 'France', latitude: 48.85, longitude: 2.35 };
  const texas = { id: 2, name: 'Paris', admin1: 'Texas', country: 'United States', latitude: 33.66, longitude: -95.56 };
  const search = vi.spyOn(studioApi.weather, 'searchLocations')
    .mockResolvedValueOnce({ items: [] })
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValue({ items: [france, texas] });
  let confirm!: (data: WeatherPayload) => void;
  const forecast = vi.spyOn(studioApi.weather, 'get').mockImplementation(() => new Promise((resolve) => { confirm = resolve; }));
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
    city: texas.name, temperature: 21, unit: 'C', condition: 'Clear', icon: 'clear-day', updatedAt: Date.now(), stale: false,
    location: { ...texas, timezone: 'America/Chicago', utcOffsetSeconds: -21600, source: 'manual' },
  });
  await vi.waitFor(() => expect(saveState.canSave).toBe(true));
  await wrapper.get('[aria-label="widget.weather.fahrenheit"]').trigger('click');
  save();
  expect(wrapper.emitted('save')).toEqual([['test', {
    widgetType: 'weather', locationMode: 'manual', city: 'Paris', unit: 'F', location: texas,
  }]]);
  expect(forecast).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenLastCalledWith('Paris', 'zh', expect.any(AbortSignal));
});

it('allows unit changes for a saved location without a request and discards it when saving automatic mode', async () => {
  const location = { id: 1, name: '武汉', latitude: 30.58, longitude: 114.27 };
  const forecast = vi.spyOn(studioApi.weather, 'get').mockRejectedValue(new ApiError('offline', 0));
  const wrapper = open('weatherDetails', { widgetType: 'weatherDetails', locationMode: 'manual', city: location.name, location });
  await vi.waitFor(() => expect(wrapper.text()).toContain(location.name));
  await wrapper.get('[aria-label="widget.weather.fahrenheit"]').trigger('click');
  save();
  expect(forecast).not.toHaveBeenCalled();
  expect(wrapper.emitted('save')?.[0]?.[1]).toMatchObject({ unit: 'F', location });
  await wrapper.get('.weather-setting-row button, button.weather-setting-row').trigger('click');
  save();
  expect(wrapper.emitted('save')?.[1]?.[1]).toEqual({
    widgetType: 'weatherDetails', locationMode: 'auto', unit: 'F', city: '',
  });
});
