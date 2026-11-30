import { createRouter, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router'
import { enabledFeatures } from '@/app/registry'
import { routeLoading } from '@/core/shared/route-state'
import NotFoundPage from '@/pages/NotFoundPage.vue'

export { routeLoading }

declare module 'vue-router' {
  interface RouteMeta {
    shell?: 'viewport' | 'scroll'
    titleKey?: string
    navigation?: boolean
  }
}

/**
 * Routes are generated from the registry. Feature barrels own lazy `() => import(...)` components.
 */
export function createAppRouter(): Router {
  const routes: RouteRecordRaw[] = enabledFeatures().flatMap((feature) =>
    feature.routes.map((route) => ({
      ...route,
      meta: { ...route.meta, feature: feature.id },
    })),
  )

  if (!routes.some((route) => route.path === '/')) {
    throw new Error('The desktop feature must register the root route.')
  }

  routes.push({
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundPage,
    meta: { feature: 'not-found', titleKey: 'page.missing' },
  })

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
