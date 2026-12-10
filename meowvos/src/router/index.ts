import { createRouter, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router'
import { enabledFeatures } from '@/app/registry'
import { routeLoading } from '@/core/shared/route-state'

declare module 'vue-router' {
  interface RouteMeta {
    shell?: 'viewport' | 'scroll'
    titleKey?: string
    navigation?: boolean
    waitsForDesktop?: boolean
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
  )

  if (!routes.some((route) => route.path === '/')) {
    throw new Error('The desktop feature must register the root route.')
  }

  routes.push({ path: '/:pathMatch(.*)*', redirect: '/' })

  const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
  })

  router.beforeEach((to, from) => {
    if (to.path !== from.path) routeLoading.value = true
    return true
  })

  router.afterEach(() => {
    routeLoading.value = false
  })
  router.onError(() => {
    routeLoading.value = false
  })

  return router
}
