import { centredRect } from '@/shared/windows/geometry';
import type { WidgetDefinition } from '../contract';
import ClockTitleAction from './ClockTitleAction.vue';
import ClockAddAction from './ClockAddAction.vue';
import { createClockAppState } from './clockAppState';

export const clockDefinition: WidgetDefinition<'clock'> = {
  type: 'clock',
  appId: 'app-clock',
  meta: {
    icon: 'clock',
    order: 20,
    keywords: ['clock', '时间', '时区'],
    labelKey: 'widget.clock',
    source: 'local',
  },
  card: () => import('./ClockWidget.vue'),
  detail: {
    load: () => import('./ClockApp.vue'),
    titleKey: 'widget.clock',
    editSource: false,
    addTarget: 'desktop',
    createState: createClockAppState,
    flushFullscreen: true,
    frame: () => ({
      headerStyle: {},
      titleStyle: {},
      tintedHeader: false,
      titleAction: ClockTitleAction,
      titleActionStart: true,
      titleActions: [ClockAddAction],
    }),
    placement: {
      initialRect: (viewport) => centredRect(900, 620, viewport),
      minimum: { width: 360, height: 460 },
      aboveDock: true,
      maximizable: true,
      maximizeToFullscreen: true,
    },
  },
  layout: {
    defaultSize: 'medium',
    sizes: ['mini', 'small', 'medium'],
    unframedSizes: ['mini', 'medium'],
  },
  configEditor: () => import('./ClockConfigEditor.vue'),
  config: {
    default: () => ({ widgetType: 'clock', timezone: '' }),
    backupKeys: ['timezone'],
  },
};
