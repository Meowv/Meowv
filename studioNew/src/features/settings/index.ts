import type { RouteRecordRaw } from 'vue-router'
import type { FeatureApp } from '@/app/registry'
import { settingsWindowRect } from '@/shared/windows/geometry'

const routes: RouteRecordRaw[] = [
  {
    path: '/settings',
    name: 'settings',
    component: () => import('./SettingsPage.vue'),
    meta: { title: '设置', shell: 'viewport' },
  },
]

export const settingsFeature: FeatureApp = {
  id: 'settings',
  windows: [{
    id: 'settings',
    titleKey: 'desktop.settings',
    load: () => import('./SettingsWindow.vue'),
    placement: { initialRect: settingsWindowRect },
  }],
  path: '/settings',
  nav: { label: '设置', icon: '⚙️', order: 30 },
  routes,
}
