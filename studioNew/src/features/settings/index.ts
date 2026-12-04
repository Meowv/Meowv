import type { FeatureApp } from '@/contracts/feature'
import { SETTINGS_APP_ID } from '@/domain/systemApps'
import { SETTINGS_WINDOW_SPEC, settingsWindowRect } from '@/shared/windows/geometry'

/** 设置只作为桌面窗口提供，不再注册整页路由与顶部导航。 */
export const settingsFeature: FeatureApp = {
  id: 'settings',
  windows: [{
    id: 'settings',
    titleKey: 'desktop.settings',
    stage: { key: SETTINGS_APP_ID, icon: 'settings' },
    floating: true,
    desktopApp: true,
    customTitle: true,
    props: (_t, payload) => ({ destination: payload }),
    load: () => import('./SettingsWindow.vue'),
    placement: {
      initialRect: settingsWindowRect,
      minimum: SETTINGS_WINDOW_SPEC.minimum,
      aboveDock: true,
    },
  }],
}
