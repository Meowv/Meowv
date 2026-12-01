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
 * Desktop feature app. Registration is the only integration point; the shell, router and bootstrap
 * hold no `isDesktopPage` branch. No network call is made in `setup` — remote widgets are gated and
 * fetched lazily by their own components through `@/features/providers`.
 */
export const desktopFeature: FeatureApp = {
  id: 'desktop',
  path: '/',
  nav: { labelKey: 'nav.desktop', icon: '🏠', order: 0 },
  routes,
}

// Shared locally-owned stores. `@/features/settings` and `@/features/explore` consume these so the
// desktop, the settings window and the explore window all read the same scoped layout/preferences.
export { useDesktopStore } from './stores/desktop'
export { useSettingsStore } from './stores/settings'
export { BUILTIN_WALLPAPERS } from './data/defaultLayout'
