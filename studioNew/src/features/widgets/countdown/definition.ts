import type { WidgetDefinition } from '../contract';
import { dateTimeInputValue } from '../runtime/dateTime';

export const countdownDefinition: WidgetDefinition<'countdown'> = {
  type: 'countdown',
  meta: {
    icon: 'countdown',
    order: 50,
    keywords: ['countdown', '计时'],
    labelKey: 'widget.countdown',
    source: 'local',
  },
  card: () => import('./CountdownWidget.vue'),
  layout: { defaultSize: 'medium', sizes: ['small', 'medium'] },
  config: {
    fields: [
      { key: 'eventName', kind: 'text', labelKey: 'widget.countdown.eventName', maxLength: 40 },
      { key: 'targetDate', kind: 'datetime', labelKey: 'widget.countdown.targetDate' },
    ],
    default: () => ({
      widgetType: 'countdown',
      eventName: '',
      targetDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    }),
    validate: (draft) =>
      dateTimeInputValue(String(draft.targetDate ?? ''))
        ? undefined
        : { field: 'targetDate', messageKey: 'widget.config.invalidDate' },
  },
};
