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
    defaultSize: 'small',
    sizes: ['mini', 'small', 'medium'],
    unframedSizes: ['mini'],
  },
  interaction: { contextMenuEdit: false },
  config: {
    default: () => ({ widgetType: 'radio' }),
  },
};
