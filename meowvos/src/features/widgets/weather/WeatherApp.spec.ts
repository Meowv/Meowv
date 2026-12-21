import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ref, shallowRef } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ApiError, meowvOSApi } from '@/core/api';
import type { WeatherPayload } from '@/core/api/types';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { defaultT } from '@/i18n';
import {
  createWindowCommandRegistry,
  WINDOW_COMMAND_BIND,
  type WindowCommandProvider,
} from '@/shared/windows/commands';
import WeatherApp from './WeatherApp.vue';
import { previewWeather } from './preview';

const shanghai = { id: 1, name: '上海', latitude: 31.23, longitude: 121.47 };
const beijing = { id: 2, name: '北京', latitude: 39.9, longitude: 116.4 };

function forecast(location: typeof shanghai, temp: number): WeatherPayload {
  const sample = previewWeather(defaultT);
  return {
    ...sample,
    city: location.name,
    temperature: temp,
    updatedAt: Date.now(),
    location: { ...sample.location!, ...location, source: 'manual' },
  };
}

const commands = createWindowCommandRegistry(
  () => true,
  () => 0,
);
async function open(locations = [shanghai, beijing]) {
  const storage = new ScopedStorage(new MemoryStorageAdapter(), {
    serverOrigin: 'https://meowv-os.example',
    userId: 'test',
  });
  await storage.setJson('weather-app', {
    version: 1,
    locations,
    selectedLocationId: shanghai.id,
    sidebarOpen: true,
    unit: 'C',
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(960);
  const wrapper = mount(WeatherApp, {
    props: {
      item: { id: 'weather', type: 'widget', title: '天气', widgetType: 'weather' },
      language: 'zh',
      t: defaultT,
      host: { canAddWidget: () => true, addWidget: vi.fn(), updateConfig: vi.fn() },
    },
    global: {
      provide: {
        [WINDOW_COMMAND_BIND as symbol]: (provider: WindowCommandProvider) =>
          commands.register('weather', provider),
        [BOOT_RESULT_KEY as symbol]: {
          scopeReady: ref(true),
          scopeStorage: shallowRef(storage),
        },
      },
      stubs: { WeatherScene: true, WeatherCityCard: { template: '<button></button>' } },
    },
  });
  await flushPromises();
  return wrapper;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('uses the same units in the menu and sidebar without changing city or refetching', async () => {
  const api = vi.spyOn(meowvOSApi.weather, 'get').mockResolvedValue(forecast(shanghai, 20));
  const view = await open();
  try {
    const selected = () => commands.entries('weather').find((entry) => entry.checked)?.id;
    expect(selected()).toBe('view.unit.C');
    expect(commands.open('weather')?.run('view.unit.F', 'menu')).toBe(true);
    await flushPromises();
    expect(view.get('.weather-hero-temperature').text()).toContain('68');
    expect(view.get('.weather-unit-choice [aria-pressed="true"]').text()).toBe('°F');
    await view.get('.weather-unit-choice button:first-child').trigger('click');
    expect(selected()).toBe('view.unit.C');
    expect(view.get('.weather-hero-temperature').text()).toContain('20');
    expect(view.get('.weather-app-hero h2').text()).toBe('上海');
    expect(api).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
  }
});

it('names the pending city without showing the previous reading under its name', async () => {
  let reject!: (error: ApiError) => void;
  const api = vi
    .spyOn(meowvOSApi.weather, 'get')
    .mockResolvedValueOnce(forecast(shanghai, 24))
    .mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    )
    .mockResolvedValueOnce(forecast(beijing, 9));
  const view = await open();
  try {
    const heading = () => view.get('.weather-app-hero h2').text();
    expect(heading()).toBe('上海');
    await view.get('[data-weather-location="2"] button').trigger('click');
    await flushPromises();
    expect(heading()).toBe('天气预报');
    expect(view.get('.weather-app-status').text()).toContain('正在加载「北京」');
    expect(view.find('.weather-hero-temperature').exists()).toBe(false);

    reject(new ApiError('not found', 404, 'weather_city_not_found'));
    await flushPromises();
    expect(view.get('.weather-app-status').text()).toContain('「北京」');
    expect(view.find('.weather-hero-temperature').exists()).toBe(false);

    await view.get('.weather-retry').trigger('click');
    await flushPromises();
    expect(api).toHaveBeenLastCalledWith(beijing, 'zh', 'C', expect.any(AbortSignal));
    expect(heading()).toBe('北京');
    expect(view.get('.weather-hero-temperature').text()).toContain('9');
  } finally {
    view.unmount();
  }
});

it('keeps the original forecast explicitly labeled during city validation and after rejection', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
  let reject!: (error: ApiError) => void;
  vi.spyOn(meowvOSApi.weather, 'searchLocations').mockResolvedValue({ items: [beijing] });
  vi.spyOn(meowvOSApi.weather, 'get')
    .mockResolvedValueOnce(forecast(shanghai, 24))
    .mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
  const view = await open([shanghai]);
  try {
    await view.get('input[type="search"]').setValue('北京');
    await vi.advanceTimersByTimeAsync(350);
    await view.get('[role="option"]').trigger('click');
    expect(view.get('.weather-app-hero h2').text()).toBe('上海');
    expect(view.get('.weather-hero-temperature').text()).toContain('24');
    expect(view.get('.weather-app-hero .weather-app-status').text()).toContain('正在验证「北京」');

    reject(new ApiError('offline', 0));
    await flushPromises();
    expect(view.get('.weather-picker-status').text()).toContain('「北京」');
    expect(view.get('.weather-app-hero h2').text()).toBe('上海');
    expect(view.get('.weather-hero-temperature').text()).toContain('24');
    expect(view.find('.weather-app-hero .weather-app-status').exists()).toBe(false);
    expect(view.find('[data-weather-location="2"]').exists()).toBe(false);
  } finally {
    view.unmount();
  }
});

it('adds a saved location to the desktop from its context menu', async () => {
  vi.spyOn(meowvOSApi.weather, 'get').mockResolvedValue(forecast(shanghai, 20));
  const view = await open();
  try {
    await view
      .get('[data-weather-location="2"] button')
      .trigger('contextmenu', { clientX: 20, clientY: 30 });
    const menu = new DOMWrapper(document.body).get('[role="menu"]');
    expect(menu.attributes('style')).toContain('z-index: 1200');
    expect(menu.findAll('button').map((button) => button.text())).toEqual(['添加到桌面', '删除']);
    await menu
      .findAll('button')
      .find((button) => button.text() === '添加到桌面')!
      .trigger('click');
    expect(view.emitted('add-widget')).toEqual([
      [
        'weather',
        'medium',
        {
          widgetType: 'weather',
          locationMode: 'manual',
          location: beijing,
          city: '北京',
          unit: 'C',
        },
      ],
    ]);
  } finally {
    view.unmount();
  }
});

it('adds the automatic location to the desktop from its context menu', async () => {
  vi.spyOn(meowvOSApi.weather, 'get').mockResolvedValue(forecast(shanghai, 20));
  const view = await open();
  try {
    await view
      .get('.weather-location-list > li:first-child button')
      .trigger('contextmenu', { clientX: 20, clientY: 30 });
    const menu = new DOMWrapper(document.body).get('[role="menu"]');
    expect(menu.findAll('button').map((button) => button.text())).toEqual(['添加到桌面']);
    await menu.get('button').trigger('click');
    expect(view.emitted('add-widget')).toEqual([
      ['weather', 'medium', { widgetType: 'weather', locationMode: 'auto', city: '', unit: 'C' }],
    ]);
  } finally {
    view.unmount();
  }
});
