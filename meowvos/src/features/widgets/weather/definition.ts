import { centredRect } from '@/shared/windows/geometry';
import type { WidgetConfig, WeatherWidgetType } from '@/domain/widget';
import type { WidgetDefinition } from '../contract';
import WeatherSidebarAction from './WeatherSidebarAction.vue';
import { createWeatherAppState } from './weatherAppState';
import { isWeatherLocationOption, weatherBackupError, weatherLocationMode } from './weatherConfig';

function defineWeather<T extends WeatherWidgetType>(
  type: T,
  order: number,
  labelKey: string,
  sizes: WidgetDefinition<T>['layout']['sizes'],
  gallery: WidgetDefinition<T>['gallery'],
): WidgetDefinition<T> {
  return {
    type,
    appId: 'app-weather',
    meta: {
      icon: 'weather',
      order,
      labelKey,
      source: 'remote',
      keywords: ['weather', '气温', '预报'],
    },
    gallery,
    card: () => import('./WeatherCard.vue'),
    detail:
      type === 'weather'
        ? {
            load: () => import('./WeatherApp.vue'),
            titleKey: 'widget.weather',
            createState: createWeatherAppState,
            editSource: false,
            flushFullscreen: true,
            frame: () => ({
              headerStyle: { background: 'transparent' },
              titleStyle: { visibility: 'hidden' },
              tintedHeader: true,
              titleAction: WeatherSidebarAction,
              titleActionStart: true,
            }),
            placement: {
              initialRect: (viewport) => centredRect(1120, 760, viewport),
              minimum: { width: 420, height: 480 },
              aboveDock: true,
              maximizable: true,
              maximizeToFullscreen: true,
            },
          }
        : undefined,
    layout: { defaultSize: 'medium', sizes, material: 'weather' },
    configEditor: () => import('./WeatherConfigEditor.vue'),
    config: {
      compact: true,
      backupKeys: ['city', 'unit', 'locationMode', 'location'],
      backupStructuredKeys: ['location'],
      backupErrorField: weatherBackupError,
      validate: (draft) =>
        weatherLocationMode(draft) === 'manual' && !isWeatherLocationOption(draft.location)
          ? { field: 'location', messageKey: 'widget.weather.chooseLocation' }
          : undefined,
      normalize: (config) => {
        if (
          config.widgetType !== 'weather' &&
          config.widgetType !== 'weatherDetails' &&
          config.widgetType !== 'weatherDaily'
        )
          return config;
        if (config.locationMode === 'auto') {
          return {
            widgetType: config.widgetType,
            city: '',
            unit: config.unit,
            locationMode: 'auto',
          };
        }
        return config;
      },
      default: () => ({ widgetType: type, city: '', unit: 'C' }) as WidgetConfig<T>,
    },
  };
}

export const weatherDefinition = defineWeather(
  'weather',
  30,
  'widget.weather',
  ['small', 'medium', 'large', 'xlarge', 'tall'],
  { sizes: ['medium', 'large', 'xlarge', 'tall'] },
);
export const weatherDetailsDefinition = defineWeather(
  'weatherDetails',
  31,
  'widget.weather.details',
  ['medium'],
  { group: 'weather' },
);
export const weatherDailyDefinition = defineWeather(
  'weatherDaily',
  32,
  'widget.weather.daily',
  ['medium'],
  { group: 'weather' },
);
