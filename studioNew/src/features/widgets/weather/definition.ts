import type { WidgetDefinition } from '../contract';

export const weatherDefinition: WidgetDefinition<'weather'> = {
  type: 'weather',
  meta: {
    icon: 'sun-cloud',
    order: 30,
    keywords: ['weather', '气温', '预报'],
    labelKey: 'widget.weather',
    source: 'remote',
  },
  card: () => import('./WeatherCard.vue'),
  layout: { defaultSize: 'medium', sizes: ['small', 'medium', 'large'], material: 'weather' },
  config: {
    fields: [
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
    ],
    default: () => ({ widgetType: 'weather', city: '', unit: 'C' }),
  },
};
