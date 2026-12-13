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
    sizes: ['medium', 'large'],
    legacySizes: ['mini', 'small'],
  },
  gallery: {
    presets: [
      {
        id: 'music-player',
        size: 'medium',
        labelKey: 'widget.music.artwork',
        config: { widgetType: 'music', variant: 'artwork' },
      },
      {
        id: 'music-daily',
        size: 'medium',
        labelKey: 'music.daily',
        config: { widgetType: 'music', variant: 'daily' },
      },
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
    sizes: ['medium'],
    fields: [
      {
        key: 'variant',
        kind: 'select',
        labelKey: 'media.appearance',
        options: [
          { value: 'artwork', labelKey: 'widget.music.artwork' },
          { value: 'daily', labelKey: 'music.daily' },
        ],
      },
    ],
    normalize: (config, size) => {
      if (config.widgetType !== 'music') return config;
      const variant = size === 'large' ? 'vinyl' : config.variant === 'daily' ? 'daily' : 'artwork';
      return config.variant === variant ? config : { ...config, variant };
    },
    backupKeys: ['variant'],
    backupErrorField: (config) =>
      config.variant === undefined ||
      config.variant === 'artwork' ||
      config.variant === 'vinyl' ||
      config.variant === 'daily'
        ? undefined
        : 'variant',
  },
};
