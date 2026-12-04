import type { WidgetDefinition } from '../contract';
import { centredRect } from '@/shared/windows/geometry';

export const weiboHotDefinition: WidgetDefinition<'weiboHot'> = {
  type: 'weiboHot',
  meta: {
    icon: 'flame',
    order: 90,
    keywords: ['weibo', '热榜', '热搜'],
    labelKey: 'widget.weiboHot',
    legacyTitles: ['Weibo Hot'],
    source: 'remote',
  },
  card: () => import('./TrendingCard.vue'),
  detail: {
    load: () => import('./TrendingDetail.vue'),
    titleKey: 'widget.weiboHot',
    placement: {
      initialRect: (viewport) =>
        centredRect(
          viewport.width >= 768 ? 560 : 500,
          Math.round(viewport.height * (viewport.width >= 768 ? 0.7 : 0.75)),
          viewport,
        ),
    },
  },
  layout: { defaultSize: 'medium', sizes: ['medium', 'large', 'tall', 'xlarge'], material: 'feed' },
  config: {
    default: () => ({ widgetType: 'weiboHot' }),
  },
};
