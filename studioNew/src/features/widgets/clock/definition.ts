import type { WidgetDefinition } from '../contract';

export const clockDefinition: WidgetDefinition<'clock'> = {
  type: 'clock',
  meta: {
    icon: 'clock',
    order: 10,
    keywords: ['clock', '时间', '时区'],
    labelKey: 'widget.clock',
    source: 'local',
  },
  card: () => import('./ClockWidget.vue'),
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
  configEditor: () => import('./ClockConfigEditor.vue'),
};
