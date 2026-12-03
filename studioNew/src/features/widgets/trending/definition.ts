import type { WidgetDefinition } from '../contract';
import { centredRect } from '@/shared/windows/geometry';

export const githubTrendingDefinition: WidgetDefinition<'githubTrending'> = {
  type: 'githubTrending',
  meta: {
    icon: 'github',
    order: 70,
    keywords: ['github', 'trending', '开源'],
    labelKey: 'widget.githubTrending',
    legacyTitles: ['GitHub Trending'],
    source: 'remote',
  },
  card: () => import('./TrendingCard.vue'),
  detail: {
    load: () => import('./TrendingDetail.vue'),
    titleKey: 'widget.githubTrending',
    placement: {
      initialRect: (viewport) =>
        centredRect(
          viewport.width >= 768 ? 560 : 500,
          Math.round(viewport.height * (viewport.width >= 768 ? 0.7 : 0.75)),
          viewport,
        ),
    },
  },
  layout: { defaultSize: 'tall', sizes: ['medium', 'large', 'tall', 'xlarge'], material: 'feed' },
  config: {
    fields: [
      {
        key: 'language',
        kind: 'select',
        labelKey: 'widget.trending.language',
        options: [
          { value: '', labelKey: 'widget.trending.allLanguages' },
          { value: 'typescript', labelKey: 'widget.trending.ts' },
          { value: 'python', labelKey: 'widget.trending.py' },
          { value: 'go', labelKey: 'widget.trending.go' },
          { value: 'rust', labelKey: 'widget.trending.rs' },
          { value: 'java', labelKey: 'widget.trending.java' },
        ],
      },
      {
        key: 'since',
        kind: 'select',
        labelKey: 'widget.trending.since',
        options: [
          { value: '', labelKey: 'widget.trending.automatic' },
          { value: 'daily', labelKey: 'widget.trending.daily' },
          { value: 'weekly', labelKey: 'widget.trending.weekly' },
          { value: 'monthly', labelKey: 'widget.trending.monthly' },
        ],
      },
    ],
    default: () => ({ widgetType: 'githubTrending', language: '', since: '' }),
  },
};

export const bilibiliHotDefinition: WidgetDefinition<'bilibiliHot'> = {
  type: 'bilibiliHot',
  meta: {
    icon: 'bilibili',
    order: 80,
    keywords: ['bilibili', 'b站', '热榜'],
    labelKey: 'widget.bilibiliHot',
    source: 'remote',
  },
  card: () => import('./TrendingCard.vue'),
  detail: {
    load: () => import('./TrendingDetail.vue'),
    titleKey: 'widget.bilibiliHot',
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
    default: () => ({ widgetType: 'bilibiliHot' }),
  },
};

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
