import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';
import { defineAsyncComponent } from 'vue';
import { centredRect } from '@/shared/windows/geometry';
import type { RouteRecordRaw } from 'vue-router';
import type { FeatureApp } from '@/contracts/feature';

const GuideSearch = defineAsyncComponent(() => import('./guide/GuideSearch.vue'));
const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'desktop',
    component: () => import('./DesktopShell.vue'),
    meta: { shell: 'viewport', navigation: false, waitsForDesktop: true },
  },
];

/**
 * 桌面功能应用。注册是唯一接入点；外壳、路由和 bootstrap 中没有 `isDesktopPage` 分支。
 * `setup` 中不发网络请求；远程组件自行加载数据。
 */
export const desktopFeature: FeatureApp = {
  id: 'desktop',
  path: '/',
  nav: { labelKey: 'nav.desktop', icon: 'house', order: 0 },
  routes,
  windows: [
    {
      id: 'guide',
      titleKey: 'guide.title',
      floating: true,
      desktopApp: true,
      load: () => import('./guide/GuideApp.vue'),
      placement: {
        initialRect: (viewport) => centredRect(1000, 700, viewport),
        minimum: { width: 340, height: 340 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      context: ({ t }) => ({
        props: { t },
        titleActionStart: true,
        titleAction: {
          component: SidebarAction,
          props: { state: windowSidebarState('guide'), controls: 'guide-app-sidebar', t },
        },
        titleActions: [{ component: GuideSearch, props: { t } }],
      }),
    },
    {
      id: 'widgets',
      titleKey: 'desktop.widgets',
      floating: true,
      desktopApp: true,
      load: () => import('./shell/WidgetGalleryWindow.vue'),
      placement: {
        initialRect: (viewport) => centredRect(1200, 720, viewport),
        minimum: { width: 640, height: 420 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
    },
  ],
};

export { useDesktopStore } from './stores/desktop';
export { createDefaultLayout } from './data/defaultLayout';
export { allItems, cloneLayout } from './engine/layoutEngine';
export { useWidgetCenterStore } from './widget-center/widgetCenterStore';
