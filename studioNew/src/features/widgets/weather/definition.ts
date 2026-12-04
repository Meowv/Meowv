import type { WidgetConfig, WeatherWidgetType } from '@/domain/widget';
import type { ConfigField, WidgetDefinition } from '../contract';

const fields: readonly ConfigField[] = [
  {
    key: 'city',
    kind: 'text',
    labelKey: 'widget.weather.city',
    placeholderKey: 'widget.weather.cityAuto',
    maxLength: 40,
  },
  {
    key: 'unit',
    kind: 'select',
    labelKey: 'widget.weather.unit',
    options: [
      { value: 'C', labelKey: 'widget.weather.celsius' },
      { value: 'F', labelKey: 'widget.weather.fahrenheit' },
    ],
  },
];

function defineWeather<T extends WeatherWidgetType>(
  type: T,
  order: number,
  labelKey: string,
  sizes: WidgetDefinition<T>['layout']['sizes'],
  gallery: WidgetDefinition<T>['gallery'],
): WidgetDefinition<T> {
  return {
    type,
    meta: {
      icon: 'weather',
      order,
      labelKey,
      source: 'remote',
      keywords: ['weather', '气温', '预报'],
    },
    gallery,
    card: () => import('./WeatherCard.vue'),
    layout: { defaultSize: 'medium', sizes, material: 'weather' },
    config: {
      fields,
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
