import type { WidgetDefinition } from '../contract';

export const radioDefinition: WidgetDefinition<'radio'> = {
  type: 'radio',
  appId: 'app-radio',
  meta: {
    icon: 'radio',
    order: 100,
    keywords: ['radio', '电台', '广播', '直播'],
    labelKey: 'widget.radio',
    source: 'local',
  },
  card: () => import('./RadioWidget.vue'),
  layout: {
    defaultSize: 'medium',
    sizes: ['medium'],
    legacySizes: ['mini', 'small', 'large'],
  },
  gallery: {
    presets: [
      {
        id: 'radio-waveform',
        size: 'medium',
        labelKey: 'widget.radio.waveform',
        config: { widgetType: 'radio', variant: 'waveform' },
      },
    ],
  },
  interaction: { interactive: true },
  config: {
    default: () => ({ widgetType: 'radio', variant: 'waveform' }),
    backupKeys: ['variant'],
    normalize: (config) => {
      if (config.widgetType !== 'radio') return config;
      const variant = 'waveform';
      return config.variant === variant ? config : { ...config, variant };
    },
    backupErrorField: (config) =>
      config.variant === undefined || config.variant === 'artwork' || config.variant === 'waveform'
        ? undefined
        : 'variant',
  },
};
