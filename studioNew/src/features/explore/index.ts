import type { FeatureApp } from '@/contracts/feature'
import { EXPLORE_APP } from '@/domain/systemApps'
import { EXPLORE_WINDOW_SPEC, exploreWindowRect } from '@/shared/windows/geometry'

/** 收藏夹只作为桌面窗口提供，不再注册整页路由与顶部导航。 */
export const exploreFeature: FeatureApp = {
  id: 'explore',
  windows: [{
    id: 'explore',
    titleKey: 'explore.title',
    floating: true,
    desktopApp: true,
    stage: { key: EXPLORE_APP.id, icon: 'explore' },
    load: () => import('./ExploreWindow.vue'),
    placement: { initialRect: exploreWindowRect, minimum: EXPLORE_WINDOW_SPEC.minimum, aboveDock: true },
    props: (t) => ({ t }),
  }],
  capability: 'explore',
}
