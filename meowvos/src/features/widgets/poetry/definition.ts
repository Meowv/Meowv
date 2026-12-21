import { centredRect } from '@/shared/windows/geometry';
import type { WidgetConfig } from '@/domain/widget';
import type { WidgetDefinition } from '../contract';
import PoetryTitleActions from './PoetryTitleActions.vue';
import { createPoetryDetailState } from './poetryDetailState';

const intervals = ['period', 'daily', 'hourly', 'manual'] as const;
const style = (variant: 'plain' | 'vertical'): WidgetConfig<'poetry'> => ({
  widgetType: 'poetry',
  variant,
  refresh: 'period',
});

export const poetryDefinition: WidgetDefinition<'poetry'> = {
  type: 'poetry',
  meta: {
    icon: 'poetry',
    order: 35,
    labelKey: 'widget.poetry',
    keywords: ['古诗', '唐诗', '宋词', '诗歌', 'poetry', 'jinrishici'],
    source: 'remote',
  },
  layout: { defaultSize: 'medium', sizes: ['medium', 'large'] },
  gallery: {
    presets: [
      {
        id: 'poetry-plain',
        size: 'medium',
        labelKey: 'widget.poetry.plain',
        config: style('plain'),
      },
      {
        id: 'poetry-vertical',
        size: 'medium',
        labelKey: 'widget.poetry.vertical',
        config: style('vertical'),
      },
      {
        id: 'poetry-landscape',
        size: 'large',
        labelKey: 'widget.poetry.landscape',
        config: style('plain'),
      },
    ],
  },
  card: () => import('./PoetryCard.vue'),
  detail: {
    load: () => import('./PoetryDetail.vue'),
    titleKey: 'widget.poetry',
    createState: createPoetryDetailState,
    frame: () => ({
      headerStyle: { background: 'transparent' },
      titleStyle: {},
      tintedHeader: true,
      titleAction: PoetryTitleActions,
    }),
    placement: {
      initialRect: (v) => centredRect(620, 600, v),
      minimum: { width: 320, height: 360 },
      aboveDock: true,
    },
  },
  interaction: { interactive: true },
  config: {
    compact: true,
    default: () => style('plain'),
    normalize(config) {
      if (config.widgetType !== 'poetry') return style('plain');
      const variant = config.variant === 'vertical' ? 'vertical' : 'plain';
      const refresh = intervals.find((value) => value === config.refresh) ?? 'period';
      if (
        config.variant === variant &&
        config.refresh === refresh &&
        Object.keys(config).length === 3
      )
        return config;
      return { widgetType: 'poetry', variant, refresh };
    },
    fields: [
      {
        key: 'refresh',
        labelKey: 'widget.poetry.refresh',
        kind: 'select',
        options: intervals.map((value) => ({ value, labelKey: 'widget.poetry.' + value })),
      },
    ],
    backupKeys: ['variant', 'refresh'],
    backupErrorField: ({ variant, refresh }) =>
      variant !== undefined && variant !== 'plain' && variant !== 'vertical'
        ? 'variant'
        : refresh !== undefined && !intervals.some((option) => option === refresh)
          ? 'refresh'
          : undefined,
  },
};
