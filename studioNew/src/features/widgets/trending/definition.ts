import type { WidgetDefinition } from '../contract';

export const weiboHotDefinition: WidgetDefinition<'weiboHot'> = {
  type: 'weiboHot',
  meta: {
    icon: 'trending',
    order: 90,
    keywords: ['weibo', '热榜', '热搜'],
    labelKey: 'widget.weiboHot',
    legacyTitles: ['Weibo Hot'],
    source: 'remote',
  },
  card: () => import('./TrendingCard.vue'),
  layout: { defaultSize: 'medium', sizes: ['medium', 'large', 'tall', 'xlarge'], material: 'feed' },
  config: {
    default: () => ({ widgetType: 'weiboHot' }),
  },
};
