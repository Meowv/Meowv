import { createRouter, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router'
import { enabledFeatures } from '@/app/registry'
import { routeLoading } from '@/core/shared/route-state'
import HomePage from '@/pages/HomePage.vue'
import NotFoundPage from '@/pages/NotFoundPage.vue'

export { routeLoading }

declare module 'vue-router' {
  interface RouteMeta {
    shell?: 'viewport' | 'scroll'
  }
}

/** Prefix used in document titles; a route may override it with `meta.title`. */
const SITE_TITLE = 'Meowv Studio'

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
          meta: { feature: 'home', title: '首页' },
        },
        ...fromFeatures,
      ]

  routes.push({
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundPage,
    meta: { feature: 'not-found', title: '页面未找到' },
  })

  const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
  })

  router.beforeEach((to) => {
    routeLoading.value = true
    const title = typeof to.meta.title === 'string' ? to.meta.title : ''
    document.title = title ? `${title} · ${SITE_TITLE}` : SITE_TITLE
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
