import type { RouteRecordRaw } from 'vue-router'
import type { FeatureApp } from '@/app/registry'

const routes: RouteRecordRaw[] = [
  {
    path: '/settings',
    name: 'settings',
    component: () => import('./SettingsPage.vue'),
    meta: { title: '设置' },
  },
]

export const settingsFeature: FeatureApp = {
  id: 'settings',
  path: '/settings',
  nav: { label: '设置', icon: '⚙️', order: 30 },
  routes,
}

export { default as SettingsWindow } from './SettingsWindow.vue'
