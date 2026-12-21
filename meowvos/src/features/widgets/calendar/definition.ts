import type { WidgetDefinition } from '../contract';
import { centredRect } from '@/shared/windows/geometry';

export const calendarDefinition: WidgetDefinition<'calendar'> = {
  type: 'calendar',
  appId: 'app-calendar',
  meta: {
    icon: 'calendar',
    order: 30,
    keywords: ['calendar', '日期', '月历'],
    labelKey: 'widget.calendar',
    source: 'local',
  },
  gallery: {
    presets: [
      { id: 'calendar-mini', size: 'mini' },
      { id: 'calendar-small', size: 'small' },
      {
        id: 'calendar-date',
        size: 'medium',
        labelKey: 'widget.calendar.variant.date',
        config: { widgetType: 'calendar', variant: 'date' },
      },
      {
        id: 'calendar-month',
        size: 'medium',
        labelKey: 'widget.calendar.variant.month',
        config: { widgetType: 'calendar', variant: 'month' },
      },
    ],
  },
  card: () => import('./CalendarWidget.vue'),
  detail: {
    load: () => import('./CalendarDetail.vue'),
    titleKey: 'widget.calendar',
    flushFullscreen: true,
    placement: {
      initialRect: (viewport) => centredRect(1040, 720, viewport),
      minimum: { width: 640, height: 480 },
      aboveDock: true,
      maximizable: true,
      maximizeToFullscreen: true,
    },
  },
  interaction: { contextMenuEdit: false },
  layout: {
    defaultSize: 'medium',
    sizes: ['mini', 'small', 'medium'],
    unframedSizes: ['mini'],
  },
  config: {
    default: () => ({ widgetType: 'calendar', variant: 'month' }),
    normalize: (config) =>
      config.widgetType === 'calendar' && config.variant !== 'date' && config.variant !== 'month'
        ? { widgetType: 'calendar', variant: 'month' }
        : config,
    backupKeys: ['variant'],
    backupErrorField: ({ variant }) =>
      variant !== undefined && variant !== 'date' && variant !== 'month' ? 'variant' : undefined,
  },
};
