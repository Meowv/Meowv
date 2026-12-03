import type { WidgetDefinition } from '../contract';
import { centredRect } from '@/shared/windows/geometry';

export const calculatorDefinition: WidgetDefinition<'calculator'> = {
  type: 'calculator',
  meta: {
    icon: 'calculator',
    order: 60,
    keywords: ['calculator', '计算'],
    labelKey: 'widget.calculator',
    source: 'local',
  },
  card: () => import('./CalculatorWidget.vue'),
  detail: {
    load: () => import('./CalculatorPanel.vue'),
    titleKey: 'widget.calculator',
    placement: {
      initialRect: (viewport) => centredRect(380, Math.min(620, viewport.height - 96), viewport),
    },
  },
  layout: { defaultSize: 'small', sizes: ['small'] },
  config: {
    default: () => ({ widgetType: 'calculator' }),
  },
};
