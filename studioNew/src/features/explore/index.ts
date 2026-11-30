import type { RouteRecordRaw } from 'vue-router'
import type { FeatureApp } from '@/app/registry'
import { exploreWindowRect } from '@/shared/windows/geometry'

const routes: RouteRecordRaw[] = [
  {
    path: '/explore',
    name: 'explore',
    component: () => import('./ExplorePage.vue'),
    meta: { titleKey: 'nav.explore', shell: 'viewport' },
  },
]

export const exploreFeature: FeatureApp = {
  id: 'explore',
  windows: [{
    id: 'explore',
    titleKey: 'explore.title',
    load: () => import('./ExploreWindow.vue'),
    placement: { initialRect: exploreWindowRect },
    props: (t) => ({ t }),
  }],
  path: '/explore',
  nav: { labelKey: 'nav.explore', icon: '🌐', order: 20 },
  routes,
  capability: 'explore',
}
