import type { WidgetDefinition } from '../contract';
export const booksContinueDefinition: WidgetDefinition<'booksContinue'> = {
  type: 'booksContinue',
  appId: 'app-books',
  meta: {
    order: 85,
    icon: 'books',
    keywords: ['阅读', '书架', 'books'],
    source: 'local',
    labelKey: 'widget.booksContinue',
  },
  card: () => import('./ContinueWidget.vue'),
  layout: { defaultSize: 'medium', sizes: ['medium'] },
  config: {
    default: () => ({ widgetType: 'booksContinue' }),
    normalize: () => ({ widgetType: 'booksContinue' }),
  },
  interaction: { interactive: true },
};
