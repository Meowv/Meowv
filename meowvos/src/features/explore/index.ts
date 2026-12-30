import { defineAsyncComponent } from 'vue';
import type { FeatureApp } from '@/contracts/feature';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';
import { EXPLORE_WINDOW_SPEC, exploreWindowRect } from '@/shared/windows/geometry';

const ExploreFolderTitleAction = defineAsyncComponent(
  () => import('./ExploreFolderTitleAction.vue'),
);

/** 收藏夹只作为桌面窗口提供，不再注册整页路由与顶部导航。 */
export const exploreFeature: FeatureApp = {
  id: 'explore',
  windows: [
    {
      id: 'explore',
      titleKey: 'explore.title',
      floating: true,
      desktopApp: true,
      load: () => import('./ExploreWindow.vue'),
      placement: {
        initialRect: exploreWindowRect,
        minimum: EXPLORE_WINDOW_SPEC.minimum,
        aboveDock: true,
      },
      props: (t) => ({ t }),
      context: (context) => ({
        titleAction: {
          component: SidebarAction,
          props: {
            state: windowSidebarState('explore'),
            t: context.t,
            controls: 'explore-app-sidebar',
          },
        },
        titleActionStart: true,
        titleActions: [{ component: ExploreFolderTitleAction, props: {} }],
      }),
    },
  ],
  capability: 'explore',
};
