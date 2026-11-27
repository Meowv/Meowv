import type { RouteRecordRaw } from 'vue-router'
import type { FeatureApp } from '@/app/registry'

const routes: RouteRecordRaw[] = [
  {
    path: '/explore',
    name: 'explore',
    component: () => import('./ExplorePage.vue'),
    meta: { title: '探索世界' },
  },
]

export const exploreFeature: FeatureApp = {
  id: 'explore',
  path: '/explore',
  nav: { label: '探索世界', icon: '🌐', order: 20 },
  routes,
  capability: 'explore',
}

export { default as ExploreWindow } from './ExploreWindow.vue'
