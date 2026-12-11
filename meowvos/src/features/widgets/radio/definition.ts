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
    sizes: ['small', 'medium', 'large'],
    legacySizes: ['mini'],
  },
  gallery: {
    presets: [
      { id: 'radio-compact', size: 'small' },
      {
        id: 'radio-waveform',
        size: 'medium',
        labelKey: 'widget.radio.waveform',
        config: { widgetType: 'radio', variant: 'waveform' },
      },
      {
        id: 'radio-wide-waveform',
        size: 'large',
        labelKey: 'widget.radio.wideWaveform',
        config: { widgetType: 'radio', variant: 'waveform' },
      },
    ],
  },
  interaction: { interactive: true },
  config: {
    default: () => ({ widgetType: 'radio', variant: 'artwork' }),
    normalize: (config, size = 'medium') => {
      if (config.widgetType !== 'radio') return config;
      const variant = size === 'small' ? 'artwork' : 'waveform';
      return config.variant === variant ? config : { ...config, variant };
    },
    backupErrorField: (config) =>
      config.variant === undefined || config.variant === 'artwork' || config.variant === 'waveform'
        ? undefined
        : 'variant',
  },
};
