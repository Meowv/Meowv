import { afterEach, expect, it, vi } from 'vitest'
import { ApiClient, resolveApiBaseUrl, setApiClient } from './client'
import { studioApi } from './endpoints'

afterEach(() => setApiClient(null))

it('uses PATCH for partial preference writes', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ preferences: {} }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getToken: () => 'session', fetchImpl }))
  await studioApi.user.mergePreferences({ language: 'zh' })
  expect(fetchImpl.mock.calls[0]).toEqual(['/api/studio/user/preferences', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ preferences: { language: 'zh' } }),
  })])
})

it('uploads and downloads background images with the current bearer token', async () => {
  const image = new Blob(['image'], { type: 'image/png' })
  const fetchImpl = vi.fn<typeof fetch>(async (_url, options) =>
    options?.method === 'GET'
      ? new Response('image', { headers: { 'Content-Type': 'image/png' } })
      : Response.json({ reference: 'cloud-wallpaper:' + 'a'.repeat(64) }),
  )
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getToken: () => 'session-a', fetchImpl }))
  await studioApi.user.uploadBackground(image)
  const downloaded = await studioApi.user.background('a'.repeat(64))
  await studioApi.user.deleteBackground('a'.repeat(64))
  expect(downloaded.type).toBe('image/png')
  expect(downloaded.size).toBe(5)
  const [uploadUrl, uploadOptions] = fetchImpl.mock.calls[0]!
  expect(uploadUrl).toBe('/api/studio/user/background')
  expect(uploadOptions?.body).toBeInstanceOf(FormData)
  expect((uploadOptions?.body as FormData).get('file')).toBeInstanceOf(File)
  expect(new Headers(uploadOptions?.headers).has('Content-Type')).toBe(false)
  expect(fetchImpl.mock.calls[1]?.[0]).toBe(
    '/api/studio/user/background?revision=' + 'a'.repeat(64),
  )
  expect(fetchImpl.mock.calls[2]?.[0]).toBe(fetchImpl.mock.calls[1]?.[0])
  for (const [, options] of fetchImpl.mock.calls)
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer session-a')
})

it('parses authenticated image errors using the existing API error envelope', async () => {
  const unauthorized = vi.fn()
  const client = new ApiClient({
    baseUrl: '/api/studio',
    getToken: () => 'session',
    onUnauthorized: unauthorized,
    fetchImpl: async () =>
      Response.json({ error: 'Session expired', code: 'unauthorized' }, { status: 401 }),
  })
  await expect(client.getBlob('/user/background')).rejects.toMatchObject({
    status: 401,
    code: 'unauthorized',
  })
  expect(unauthorized).toHaveBeenCalledOnce()
})

it('keeps the request timeout active until the binary response body finishes', async () => {
  const client = new ApiClient({
    baseUrl: '/api/studio',
    timeoutMs: 10,
    fetchImpl: async (_url, options) =>
      ({
        status: 200,
        ok: true,
        headers: new Headers(),
        blob: () =>
          new Promise((_resolve, reject) =>
            options?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            ),
          ),
      }) as Response,
  })
  await expect(client.getBlob('/user/background')).rejects.toMatchObject({
    status: 0,
    code: 'timeout',
  })
})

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

it('resends verification anonymously by email', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ message: 'sent' }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getToken: () => 'session', fetchImpl }))

  await studioApi.auth.resendVerification('user@example.com')

  expect(fetchImpl).toHaveBeenCalledOnce()
  const [url, options] = fetchImpl.mock.calls[0]!
  expect(url).toBe('/api/studio/auth/resend-verification')
  expect(options?.method).toBe('POST')
  expect(options?.body).toBe(JSON.stringify({ email: 'user@example.com' }))
  expect(new Headers(options?.headers).has('Authorization')).toBe(false)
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

it('reads the public catalog through the new API without sending the session token', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ categories: [], sites: [], results: [] }))
  const client = new ApiClient({ baseUrl: '/api/studio', getToken: () => 'private-session', fetchImpl })
  setApiClient(client)
  const controller = new AbortController()

  await studioApi.catalog.categories(controller.signal)
  await studioApi.catalog.sites('category/id', controller.signal)
  await studioApi.catalog.search('  AI & 搜索  ', 30, controller.signal)

  expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
    '/api/studio/preset-categories',
    '/api/studio/preset-categories/category%2Fid/sites',
    '/api/studio/preset-sites/search?q=AI%20%26%20%E6%90%9C%E7%B4%A2&limit=30',
  ])
  for (const [, options] of fetchImpl.mock.calls) {
    expect(new Headers(options?.headers).has('Authorization')).toBe(false)
    expect(options?.signal).toBeInstanceOf(AbortSignal)
  }
  expect(studioApi.catalog.faviconBaseUrl()).toBe('/api/studio/favicon?size=64')
})

it('requests weather through the public Studio API with the city, language and unit', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ temperature: 32 }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getToken: () => 'test-session', fetchImpl }))
  await expect(studioApi.weather.get('  北京 & 周边  ', 'zh', 'F')).resolves.toEqual({ temperature: 32 })
  await studioApi.weather.get('  ', 'en', 'C')

  const requests = fetchImpl.mock.calls.map(([url, options]) => ({
    query: Object.fromEntries(new URL(String(url), 'http://test.local').searchParams),
    path: new URL(String(url), 'http://test.local').pathname,
    authorization: new Headers(options?.headers).get('Authorization'),
  }))
  expect(requests).toEqual([
    { path: '/api/studio/weather', query: { city: '北京 & 周边', lang: 'zh', unit: 'F' }, authorization: null },
    { path: '/api/studio/weather', query: { lang: 'en', unit: 'C' }, authorization: null },
  ])
})

it('requests the four feeds anonymously through the Studio API', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ items: [] }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getToken: () => 'test-session', fetchImpl }))
  await studioApi.trending.github({ language: 'c++', since: 'weekly' })
  await studioApi.trending.github({})
  await studioApi.trending.weibo()
  await studioApi.trending.list('bilibili')
  await studioApi.trending.list('bbc')
  expect(fetchImpl.mock.calls.map(([url, options]) => [
    url, new Headers(options?.headers).has('Authorization'),
  ])).toEqual([
    ['/api/studio/trending/github?language=c%2B%2B&since=weekly', false],
    ['/api/studio/trending/github', false],
    ['/api/studio/trending/weibo', false],
    ['/api/studio/trending/bilibili', false],
    ['/api/studio/trending/bbc', false],
  ])
})
