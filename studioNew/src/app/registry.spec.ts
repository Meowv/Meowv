import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('loads feature window definitions and keeps only the desktop navigation', async () => {
  vi.stubEnv('VITE_ENABLE_EXPLORE', 'true')
  const { featureWindow, visibleNavigation } = await import('./registry')
  const { createAppRouter } = await import('@/router')
  const router = createAppRouter()

  expect(featureWindow('auth')?.placement.compact).toBe(true)
  expect(featureWindow('settings')?.load).toBeTypeOf('function')
  expect(featureWindow('explore')?.load).toBeTypeOf('function')
  expect(visibleNavigation().map((feature) => feature.id)).toEqual(['desktop'])
  expect(router.resolve('/').meta.shell).toBe('viewport')
  expect(router.resolve('/explore').matched[0]?.redirect).toBe('/')
  expect(router.resolve('/settings').matched[0]?.redirect).toBe('/')
  expect(router.resolve('/verify-email').meta.shell).toBeUndefined()
})

it('gates feature windows, routes and navigation together', async () => {
  vi.stubEnv('VITE_ENABLE_EXPLORE', 'false')
  const { featureWindow, visibleNavigation, enabledFeatures } = await import('./registry')
  const { createAppRouter } = await import('@/router')

  expect(featureWindow('explore')).toBeUndefined()
  expect(enabledFeatures().some((feature) => feature.id === 'explore')).toBe(false)
  expect(visibleNavigation().some((feature) => feature.id === 'explore')).toBe(false)
  expect(createAppRouter().resolve('/explore').matched[0]?.redirect).toBe('/')
})

it('redirects unknown routes to the desktop', async () => {
  const { createAppRouter } = await import('@/router')
  const router = createAppRouter()

  await router.push('/unknown/path')

  expect(router.currentRoute.value.path).toBe('/')
  expect(router.currentRoute.value.name).toBe('desktop')
})
