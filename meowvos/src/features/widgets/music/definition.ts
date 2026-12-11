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
      {
        id: 'music-vinyl',
        size: 'medium',
        labelKey: 'widget.music.vinyl',
        config: { widgetType: 'music', variant: 'vinyl' },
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
    default: () => ({ widgetType: 'music', variant: 'vinyl' }),
    normalize: (config, size) => {
      if (config.widgetType !== 'music') return config;
      const variant = size === 'small' ? 'artwork' : 'vinyl';
      return config.variant === variant ? config : { ...config, variant };
    },
    backupKeys: ['variant'],
    backupErrorField: (config) =>
      config.variant === undefined || config.variant === 'artwork' || config.variant === 'vinyl'
        ? undefined
        : 'variant',
  },
};
