import { createRouter, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router';
import { appDeepLinks, enabledFeatures } from '@/app/registry';
import { routeLoading } from '@/core/shared/route-state';

declare module 'vue-router' {
  interface RouteMeta {
    shell?: 'viewport' | 'scroll';
    titleKey?: string;
    appWindowId?: string;
    navigation?: boolean;
    waitsForDesktop?: boolean;
  }
}

/**
 * 路由由注册表生成。功能 barrel 自己提供懒加载的 `() => import(...)` 组件。
 */
export function createAppRouter(): Router {
  const routes: RouteRecordRaw[] = enabledFeatures().flatMap((feature) =>
    (feature.routes ?? []).map((route) => ({
      ...route,
      meta: { ...route.meta, feature: feature.id },
    })),
  );

  const desktopRoute = routes.find((route) => route.path === '/');
  const desktopComponent = desktopRoute?.component;
  if (!desktopRoute || !desktopComponent) {
    throw new Error('The desktop feature must register the root route.');
  }

  // 应用直达路径复用桌面外壳，由桌面在挂载或路径变化时打开对应窗口。
  const reservedPaths = new Set(routes.map((route) => route.path));
  for (const app of appDeepLinks()) {
    if (reservedPaths.has(app.path)) continue;
    routes.push({
      path: app.path,
      name: `app-${app.windowId}`,
      component: desktopComponent,
      props: { deepLinkApp: app.windowId },
      meta: {
        ...desktopRoute.meta,
        titleKey: app.titleKey,
        appWindowId: app.windowId,
      },
    });
  }

  routes.push({ path: '/:pathMatch(.*)*', redirect: '/' });

  const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
  });

  router.beforeEach((to, from) => {
    // 桌面与应用直达路径共用同一外壳，切换时保留已打开的窗口，不触发整页加载态。
    const sameShell = from.meta.shell === 'viewport' && to.meta.shell === 'viewport';
    if (to.path !== from.path && !sameShell) routeLoading.value = true;
    return true;
  });

  router.afterEach(() => {
    routeLoading.value = false;
  });
  router.onError(() => {
    routeLoading.value = false;
  });

  return router;
}
