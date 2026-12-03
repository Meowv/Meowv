import type { FeatureApp } from '@/contracts/feature'
import { settingsWindowRect } from '@/shared/windows/geometry'

/** 设置只作为桌面窗口提供，不再注册整页路由与顶部导航。 */
export const settingsFeature: FeatureApp = {
  id: 'settings',
  windows: [{
    id: 'settings',
    titleKey: 'desktop.settings',
    stage: { key: 'settings', icon: 'gear' },
    load: () => import('./SettingsWindow.vue'),
    placement: { initialRect: settingsWindowRect },
  }],
}
