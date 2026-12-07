import type { WidgetDefinition } from '../contract';
import { centredRect } from '@/shared/windows/geometry';
import { createCalculatorWindowState } from './calculatorState';
import CalculatorTitleAction from './CalculatorTitleAction.vue';

export const calculatorDefinition: WidgetDefinition<'calculator'> = {
  type: 'calculator',
  appId: 'app-calculator',
  meta: {
    icon: 'calculator',
    order: 60,
    keywords: ['calculator', '计算'],
    labelKey: 'widget.calculator',
    source: 'local',
    legacyTitles: ['科学计算器'],
  },
  card: () => import('./CalculatorWidget.vue'),
  detail: {
    load: () => import('./CalculatorPanel.vue'),
    titleKey: 'widget.calculator',
    createState: createCalculatorWindowState,
    placement: {
      minimum: { width: 280, height: 400 },
      initialRect: (viewport) => centredRect(320, 540, viewport),
      maximizable: false,
      aboveDock: true,
    },
    frame: () => ({
      headerStyle: { background: 'var(--calculator-header, light-dark(#f4f2ed, #272727))' },
      titleStyle: { visibility: 'hidden' },
      tintedHeader: true,
      titleAction: CalculatorTitleAction,
      resizesWithContent: true,
    }),
  },
  layout: { defaultSize: 'small', sizes: ['small'], legacySizes: ['mini'] },
  config: {
    default: () => ({ widgetType: 'calculator' }),
  },
};
