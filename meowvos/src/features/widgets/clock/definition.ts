import { centredRect } from '@/shared/windows/geometry';
import type { WidgetDefinition } from '../contract';

export const clockDefinition: WidgetDefinition<'clock'> = {
  type: 'clock',
  appId: 'app-clock',
  meta: {
    icon: 'clock',
    order: 10,
    keywords: ['clock', '时间', '时区'],
    labelKey: 'widget.clock',
    source: 'local',
  },
  card: () => import('./ClockWidget.vue'),
  detail: {
    load: () => import('./ClockApp.vue'),
    titleKey: 'widget.clock',
    placement: {
      initialRect: (viewport) => centredRect(510, 345, viewport),
      minimum: { width: 300, height: 250 },
      aboveDock: true,
    },
  },
  layout: {
    defaultSize: 'medium',
    sizes: ['mini', 'small', 'medium'],
    unframedSizes: ['mini', 'medium'],
  },
  interaction: { contextMenuEdit: false },
  config: {
    default: () => ({ widgetType: 'clock', timezone: '' }),
    backupKeys: ['timezone'],
  },
};
