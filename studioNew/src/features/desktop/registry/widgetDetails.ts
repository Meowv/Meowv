import { defineAsyncComponent, type Component } from 'vue'
import type { WidgetType } from '@/types/desktop'

export interface WidgetDetail {
  component: Component
  titleKey: string
  width: number
  height: number
}

export const widgetDetails: Partial<Record<WidgetType, WidgetDetail>> = {
  calendar: {
    component: defineAsyncComponent(() => import('../widgets/CalendarDetail.vue')),
    titleKey: 'widget.calendar',
    width: 900,
    height: 600,
  },
  calculator: {
    component: defineAsyncComponent(() => import('../widgets/CalculatorPanel.vue')),
    titleKey: 'widget.calculator',
    width: 460,
    height: 590,
  },
  stickyNote: {
    titleKey: 'widget.stickyNote',
    component: defineAsyncComponent(() => import('../widgets/StickyNoteEditor.vue')),
    width: 520,
    height: 490,
  },
}
