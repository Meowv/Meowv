import type { RouteRecordRaw } from 'vue-router'
import type { FeatureApp } from '@/app/registry'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'desktop',
    component: () => import('./DesktopShell.vue'),
    meta: { feature: 'desktop' },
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
  nav: { label: 'Desktop', icon: '🏠', order: 0 },
  routes,
}

// Shared locally-owned stores. `@/features/settings` and `@/features/explore` consume these so the
// desktop, the settings window and the explore window all read the same scoped layout/preferences.
export { useDesktopStore } from './stores/desktop'
export { useSettingsStore } from './stores/settings'
export { useWindowsStore } from './stores/windows'
export type { MutationEvent, MutationReason } from './stores/desktop'
export type { WindowId, WindowInstance } from './stores/windows'
export { createDefaultLayout, DEFAULT_WALLPAPER, BUILTIN_WALLPAPERS } from './data/defaultLayout'
export { WIDGET_REGISTRY, getWidgetDefinition, createDefaultConfig } from './registry/widgetRegistry'
