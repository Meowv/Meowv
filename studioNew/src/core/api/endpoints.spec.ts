import { afterEach, expect, it, vi } from 'vitest'
import { ApiClient, resolveApiBaseUrl, setApiClient } from './client'
import { studioApi } from './endpoints'

afterEach(() => setApiClient(null))

it('uses the Studio prefix once and keeps the host health path separate', async () => {
  const fetchImpl = vi.fn(async () => Response.json({ status: 'healthy' }))
  setApiClient(new ApiClient({
    baseUrl: resolveApiBaseUrl('http://localhost:4002/api/studio/'),
    getToken: () => 'test-session',
    fetchImpl,
  }))

  await studioApi.health()
  await studioApi.auth.config()
  await studioApi.auth.login('example', 'test-password')
  await studioApi.layout.get()
  await studioApi.admin.stats()

  expect(fetchImpl.mock.calls).toEqual([
    ['http://localhost:4002/api/health', expect.objectContaining({ method: 'GET' })],
    ['http://localhost:4002/api/studio/auth/config', expect.objectContaining({ method: 'GET' })],
    ['http://localhost:4002/api/studio/auth/login', expect.objectContaining({ method: 'POST' })],
    ['http://localhost:4002/api/studio/layout', expect.objectContaining({ method: 'GET' })],
    ['http://localhost:4002/api/studio/admin/stats', expect.objectContaining({ method: 'GET' })],
  ])
})

it('clears only the current bearer session when the server rejects it', async () => {
  let token = 'previous-session'
  const onUnauthorized = vi.fn()
  const client = new ApiClient({
    baseUrl: '/api/studio',
    getToken: () => token,
    onUnauthorized,
    fetchImpl: async () => Response.json({ error: 'Unauthorized' }, { status: 401 }),
  })
  setApiClient(client)

  await expect(studioApi.auth.login('example', 'test-password')).rejects.toMatchObject({ status: 401 })
  const staleRequest = studioApi.user.profile()
  token = 'current-session'
  await expect(staleRequest).rejects.toMatchObject({ status: 401 })
  expect(onUnauthorized).not.toHaveBeenCalled()

  await expect(studioApi.user.profile()).rejects.toMatchObject({ status: 401 })
  expect(onUnauthorized).toHaveBeenCalledTimes(1)
})
