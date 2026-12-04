import type { FeatureApp } from '@/contracts/feature'
import { exploreWindowRect } from '@/shared/windows/geometry'

/** 探索世界只作为桌面窗口提供，不再注册整页路由与顶部导航。 */
export const exploreFeature: FeatureApp = {
  id: 'explore',
  windows: [{
    id: 'explore',
    titleKey: 'explore.title',
    floating: true,
    stage: { key: 'app-explore', icon: 'explore' },
    load: () => import('./ExploreWindow.vue'),
    placement: { initialRect: exploreWindowRect },
    props: (t) => ({ t }),
  }],
  capability: 'explore',
}
