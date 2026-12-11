import type { WidgetDefinition } from '../contract';

export const musicDefinition: WidgetDefinition<'music'> = {
  type: 'music',
  appId: 'app-music',
  meta: {
    icon: 'music',
    order: 101,
    keywords: ['music', '音乐', '歌曲', '播放'],
    labelKey: 'widget.music',
    source: 'local',
  },
  card: () => import('./MusicWidget.vue'),
  layout: {
    defaultSize: 'medium',
    sizes: ['small', 'medium', 'large'],
    legacySizes: ['mini'],
  },
  gallery: {
    presets: [
      { id: 'music-compact', size: 'small' },
      { id: 'music-artwork', size: 'medium', labelKey: 'widget.music.artwork' },
      {
        id: 'music-vinyl',
        size: 'medium',
        labelKey: 'widget.music.vinyl',
        config: { widgetType: 'music', variant: 'vinyl' },
      },
      { id: 'music-wide', size: 'large', labelKey: 'media.wide' },
      {
        id: 'music-wide-vinyl',
        size: 'large',
        labelKey: 'widget.music.vinyl',
        config: { widgetType: 'music', variant: 'vinyl' },
      },
    ],
  },
  interaction: { interactive: true },
  config: {
    default: () => ({ widgetType: 'music', variant: 'artwork' }),
    normalize: (config, size) => {
      if (config.widgetType !== 'music') return config;
      const variant = size !== 'small' && config.variant === 'vinyl' ? 'vinyl' : 'artwork';
      return config.variant === variant ? config : { ...config, variant };
    },
    sizes: ['medium', 'large'],
    fields: [
      {
        key: 'variant',
        kind: 'select',
        labelKey: 'media.appearance',
        options: [
          { value: 'artwork', labelKey: 'widget.music.artwork' },
          { value: 'vinyl', labelKey: 'widget.music.vinyl' },
        ],
      },
    ],
    backupErrorField: (config) =>
      config.variant === undefined || config.variant === 'artwork' || config.variant === 'vinyl'
        ? undefined
        : 'variant',
  },
};
