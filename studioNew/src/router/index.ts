import { createRouter, createWebHashHistory, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router'
import { browserPlatform } from '@/core/platform/browser'
import { enabledFeatures } from '@/app/registry'
import { routeLoading } from '@/core/shared/route-state'
import HomePage from '@/pages/HomePage.vue'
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
 * Routes are generated from the registry; no feature page is statically imported here. Feature
 * barrels own lazy `() => import(...)` components. A bare HomePage is registered only when no
 * feature claims `/`, so the empty skeleton still renders something.
 */
export function createAppRouter(): Router {
  const fromFeatures: RouteRecordRaw[] = enabledFeatures().flatMap((feature) =>
    feature.routes.map((route) => ({
      ...route,
      meta: { ...route.meta, feature: feature.id },
    })),
  )

  const hasHome = fromFeatures.some((route) => route.path === '/')
  const routes: RouteRecordRaw[] = hasHome
    ? fromFeatures
    : [
        {
          path: '/',
          name: 'home',
          component: HomePage,
          meta: { feature: 'home', titleKey: 'nav.desktop' },
        },
        ...fromFeatures,
      ]

  routes.push({
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundPage,
    meta: { feature: 'not-found', titleKey: 'page.missing' },
  })

  const router = createRouter({
    history: browserPlatform().kind === 'extension' ? createWebHashHistory() : createWebHistory(import.meta.env.BASE_URL),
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
