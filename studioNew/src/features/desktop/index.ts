import type { RouteRecordRaw } from 'vue-router'
import type { FeatureApp } from '@/app/registry'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'desktop',
    component: () => import('./DesktopShell.vue'),
    meta: { titleKey: 'nav.desktop', shell: 'viewport', navigation: false },
  },
]

/**
 * 桌面功能应用。注册是唯一接入点；外壳、路由和 bootstrap 中没有 `isDesktopPage` 分支。
 * `setup` 中不发网络请求；远程组件由各自组件通过 `@/features/providers` 按开关延迟获取。
 */
export const desktopFeature: FeatureApp = {
  id: 'desktop',
  path: '/',
  nav: { labelKey: 'nav.desktop', icon: '🏠', order: 0 },
  routes,
}

// 本地共享的 store。`@/features/settings` 与 `@/features/explore` 也使用它们，
// 使桌面、设置窗口与探索窗口读取同一份按作用域隔离的布局/偏好。
export { useDesktopStore } from './stores/desktop'
export { useSettingsStore } from './stores/settings'
export { BUILTIN_WALLPAPERS } from './data/defaultLayout'
