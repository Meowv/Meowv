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
    defaultSize: 'small',
    sizes: ['mini', 'small', 'medium'],
    unframedSizes: ['mini'],
  },
  interaction: { contextMenuEdit: false },
  config: {
    default: () => ({ widgetType: 'music' }),
  },
};
