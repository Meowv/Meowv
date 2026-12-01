import { defineAsyncComponent, type Component } from 'vue'
import type { WidgetType } from '@/types/desktop'

interface WidgetDetail {
  component: Component
  titleKey: string
  width: number
  height: number
}

/** Default window sizes from the reference modals, clamped to the viewport at registration. */
const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth
const viewportHeight = typeof window === 'undefined' ? 900 : window.innerHeight

export const widgetDetails: Partial<Record<WidgetType, WidgetDetail>> = {
  calendar: {
    component: defineAsyncComponent(() => import('../widgets/CalendarDetail.vue')),
    titleKey: 'widget.calendar',
    width: Math.min(900, Math.max(680, viewportWidth - 180)),
    height: Math.min(600, Math.max(560, viewportHeight - 120)),
  },
  calculator: {
    component: defineAsyncComponent(() => import('../widgets/CalculatorPanel.vue')),
    titleKey: 'widget.calculator',
    width: 380,
    height: Math.min(620, viewportHeight - 96),
  },
  stickyNote: {
    titleKey: 'widget.stickyNote',
    component: defineAsyncComponent(() => import('../widgets/StickyNoteEditor.vue')),
    width: 520,
    height: Math.max(420, Math.round(viewportHeight * 0.7)),
  },
  ...Object.fromEntries(['githubTrending', 'bilibiliHot', 'weiboHot', 'bbcNews'].map((type) => [type, {
    titleKey: `widget.${type}`,
    component: defineAsyncComponent(() => import('../widgets/TrendingDetail.vue')),
    width: viewportWidth >= 768 ? 560 : 500,
    height: Math.round(viewportHeight * (viewportWidth >= 768 ? 0.7 : 0.75)),
  }])),
}
