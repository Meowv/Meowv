import type { WidgetDefinition } from '../contract';

export const weiboHotDefinition: WidgetDefinition<'weiboHot'> = {
  type: 'weiboHot',
  meta: {
    icon: 'weibo',
    order: 90,
    keywords: ['weibo', '热榜', '热搜'],
    labelKey: 'widget.weiboHot',
    source: 'remote',
  },
  card: () => import('./WeiboHotCard.vue'),
  layout: { defaultSize: 'medium', sizes: ['medium', 'large', 'tall', 'xlarge'], material: 'feed' },
  config: {
    default: () => ({ widgetType: 'weiboHot' }),
  },
};
