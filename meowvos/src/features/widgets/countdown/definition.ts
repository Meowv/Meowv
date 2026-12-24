import type { WidgetDefinition } from '../contract';
import {
  createCountdownConfig,
  normalizeCountdownConfig,
  validateCountdownBackup,
  validateCountdownConfig,
} from './countdownConfig';

export const countdownDefinition: WidgetDefinition<'countdown'> = {
  type: 'countdown',
  meta: {
    icon: 'countdown',
    order: 40,
    keywords: ['countdown', '计时', '倒计时', '正计时', '纪念日'],
    labelKey: 'widget.countdown',
    source: 'local',
  },
  card: () => import('./CountdownWidget.vue'),
  layout: { defaultSize: 'medium', sizes: ['mini', 'small', 'medium'] },
  config: {
    compact: true,
    default: createCountdownConfig,
    normalize: normalizeCountdownConfig,
    validate: validateCountdownConfig,
    backupKeys: [
      'eventName',
      'targetDate',
      'emoji',
      'message',
      'background',
      'photoId',
      'appearance',
      'repeat',
      'countMode',
      'clockDisplay',
      'startedAt',
    ],
    backupErrorField: validateCountdownBackup,
  },
  configEditor: () => import('./CountdownConfigEditor.vue'),
};
