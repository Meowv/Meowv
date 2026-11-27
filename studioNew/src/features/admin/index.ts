import type { FeatureApp } from '@/app/registry'

/**
 * The admin dashboard is a standalone HTML entry (`admin.html` → `main.ts`), not a router page:
 * it deliberately has no routes and no navigation entry in the desktop shell.
 */
export const adminFeature: FeatureApp = {
  id: 'admin',
  routes: [],
}

export { default as AdminApp } from './AdminApp.vue'
