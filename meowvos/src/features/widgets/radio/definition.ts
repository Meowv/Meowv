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
      { id: 'radio-artwork', size: 'medium', labelKey: 'widget.radio.artwork' },
      {
        id: 'radio-waveform',
        size: 'medium',
        labelKey: 'widget.radio.waveform',
        config: { widgetType: 'radio', variant: 'waveform' },
      },
      { id: 'radio-wide', size: 'large', labelKey: 'media.wide' },
      {
        id: 'radio-wide-waveform',
        size: 'large',
        labelKey: 'widget.radio.waveform',
        config: { widgetType: 'radio', variant: 'waveform' },
      },
    ],
  },
  interaction: { interactive: true },
  config: {
    default: () => ({ widgetType: 'radio', variant: 'artwork' }),
    normalize: (config) =>
      config.widgetType === 'radio' && config.variant !== 'waveform' && config.variant !== 'artwork'
        ? { widgetType: 'radio', variant: 'artwork' }
        : config,
    fields: [
      {
        key: 'variant',
        kind: 'select',
        labelKey: 'media.appearance',
        options: [
          { value: 'artwork', labelKey: 'widget.radio.artwork' },
          { value: 'waveform', labelKey: 'widget.radio.waveform' },
        ],
      },
    ],
    backupErrorField: (config) =>
      config.variant === undefined || config.variant === 'artwork' || config.variant === 'waveform'
        ? undefined
        : 'variant',
  },
};
