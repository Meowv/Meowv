import type { WidgetDefinition } from '../contract';
import { centredRect } from '@/shared/windows/geometry';

export const calendarDefinition: WidgetDefinition<'calendar'> = {
  type: 'calendar',
  meta: {
    icon: 'calendar',
    order: 20,
    keywords: ['calendar', '日期', '月历'],
    labelKey: 'widget.calendar',
    source: 'local',
  },
  card: () => import('./CalendarWidget.vue'),
  detail: {
    load: () => import('./CalendarDetail.vue'),
    titleKey: 'widget.calendar',
    placement: {
      initialRect: (viewport) =>
        centredRect(
          Math.min(900, Math.max(680, viewport.width - 180)),
          Math.min(600, Math.max(560, viewport.height - 120)),
          viewport,
        ),
    },
  },
  layout: { defaultSize: 'medium', sizes: ['small', 'medium'] },
  config: {
    default: () => ({ widgetType: 'calendar' }),
  },
};
