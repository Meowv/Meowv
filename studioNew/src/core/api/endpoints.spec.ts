import { afterEach, expect, it, vi } from 'vitest'
import { ApiClient, resolveApiBaseUrl, setApiClient } from './client'
import { studioApi } from './endpoints'

afterEach(() => setApiClient(null))

it('requires a version when replacing preferences', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ preferences: {} }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getSessionGeneration: () => 1, fetchImpl }))
  await studioApi.user.putPreferences({ language: 'zh' }, 2)
  expect(fetchImpl.mock.calls[0]).toEqual(['/api/studio/user/preferences', expect.objectContaining({
    method: 'PUT', headers: expect.objectContaining({ 'If-Match': '"preferences-2"' }), body: JSON.stringify({ preferences: { language: 'zh' } }),
  })])
})

it('uploads and downloads background images with same-origin cookies', async () => {
  const image = new Blob(['image'], { type: 'image/png' })
  const fetchImpl = vi.fn<typeof fetch>(async (_url, options) =>
    options?.method === 'GET'
      ? new Response('image', { headers: { 'Content-Type': 'image/png' } })
      : Response.json({ reference: 'cloud-wallpaper:' + 'a'.repeat(64) }),
  )
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getSessionGeneration: () => 1, fetchImpl }))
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
    expect(options?.credentials).toBe('same-origin')
})

it('parses authenticated image errors using the existing API error envelope', async () => {
  const unauthorized = vi.fn()
  const client = new ApiClient({
    baseUrl: '/api/studio',
    getSessionGeneration: () => 1, onUnauthorized: unauthorized,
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
    getSessionGeneration: () => 1, fetchImpl,
  }))

  await studioApi.health()
  await studioApi.auth.challenge('example@example.com')
  await studioApi.auth.verify('challenge', '123456')
  await studioApi.layout.get()

  expect(fetchImpl.mock.calls).toEqual([
    ['http://localhost:4002/api/health', expect.objectContaining({ method: 'GET' })],
    ['http://localhost:4002/api/studio/auth/email/challenges', expect.objectContaining({ method: 'POST', credentials: 'omit' })],
    ['http://localhost:4002/api/studio/auth/email/verify', expect.objectContaining({ method: 'POST', credentials: 'same-origin' })],
    ['http://localhost:4002/api/studio/layout', expect.objectContaining({ method: 'GET' })],
  ])
})

it('resends verification anonymously by email', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ message: 'sent' }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getSessionGeneration: () => 1, fetchImpl }))

  await studioApi.auth.challenge('user@example.com')

  expect(fetchImpl).toHaveBeenCalledOnce()
  const [url, options] = fetchImpl.mock.calls[0]!
  expect(url).toBe('/api/studio/auth/email/challenges')
  expect(options?.method).toBe('POST')
  expect(options?.body).toBe(JSON.stringify({ email: 'user@example.com' }))
  expect(new Headers(options?.headers).has('Authorization')).toBe(false)
})

it('clears only the current session when the server rejects it', async () => {
  let generation = 1
  const onUnauthorized = vi.fn()
  const client = new ApiClient({
    baseUrl: '/api/studio',
    getSessionGeneration: () => generation,
    onUnauthorized,
    fetchImpl: async () => Response.json({ error: 'Unauthorized' }, { status: 401 }),
  })
  setApiClient(client)

  await expect(studioApi.auth.verify('challenge', '123456')).rejects.toMatchObject({ status: 401 })
  const staleRequest = studioApi.user.profile()
  generation = 2
  await expect(staleRequest).rejects.toMatchObject({ status: 401 })
  expect(onUnauthorized).not.toHaveBeenCalled()

  await expect(studioApi.user.profile()).rejects.toMatchObject({ status: 401 })
  expect(onUnauthorized).toHaveBeenCalledTimes(1)
})

it('reads the public catalog through the new API without sending the session token', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ categories: [], sites: [], results: [] }))
  const client = new ApiClient({ baseUrl: '/api/studio', getSessionGeneration: () => 1, fetchImpl })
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
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getSessionGeneration: () => 1, fetchImpl }))
  await expect(studioApi.weather.get('  北京 & 周边  ', 'zh', 'F')).resolves.toEqual({ temperature: 32 })
  await studioApi.weather.get('  ', 'en', 'C')
  await studioApi.weather.get({ id: 2, name: 'Paris', latitude: 33.66, longitude: -95.56, countryCode: 'US' }, 'zh', 'C')
  await studioApi.weather.searchLocations(' 武汉 ', 'zh')

  const requests = fetchImpl.mock.calls.map(([url, options]) => ({
    query: Object.fromEntries(new URL(String(url), 'http://test.local').searchParams),
    path: new URL(String(url), 'http://test.local').pathname,
    authorization: new Headers(options?.headers).get('Authorization'),
  }))
  expect(requests).toEqual([
    { path: '/api/studio/weather', query: { city: '北京 & 周边', lang: 'zh', unit: 'F' }, authorization: null },
    { path: '/api/studio/weather', query: { lang: 'en', unit: 'C' }, authorization: null },
    { path: '/api/studio/weather', query: { lang: 'zh', unit: 'C', latitude: '33.66', longitude: '-95.56', name: 'Paris', countryCode: 'US' }, authorization: null },
    { path: '/api/studio/weather/locations', query: { q: '武汉', lang: 'zh' }, authorization: null },
  ])
})

it('requests the Weibo feed anonymously through the Studio API', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ items: [] }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getSessionGeneration: () => 1, fetchImpl }))
  await studioApi.weibo.hot()
  expect(fetchImpl.mock.calls.map(([url, options]) => [
    url, new Headers(options?.headers).has('Authorization'),
  ])).toEqual([
    ['/api/studio/trending/weibo', false],
  ])
})

it('requests the Bing daily wallpaper anonymously through the Studio API', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ url: 'https://www.bing.com/th?id=today', date: '2026-12-05', fetchedAt: 1 }))
  setApiClient(new ApiClient({ baseUrl: '/api/studio', getSessionGeneration: () => 1, fetchImpl }))
  await expect(studioApi.wallpaper.bingDaily()).resolves.toEqual({ url: 'https://www.bing.com/th?id=today', date: '2026-12-05', fetchedAt: 1 })
  expect(fetchImpl.mock.calls.map(([url, options]) => [
    url, new Headers(options?.headers).has('Authorization'),
  ])).toEqual([
    ['/api/studio/bing-daily-wallpaper', false],
  ])
})

it('binds writes to the displayed user so another tab changing the cookie cannot mix identities', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ revision: 1, preferences: {} }))
  setApiClient(new ApiClient({
    baseUrl: '/api/studio', getUserId: () => 'identity-a', getSessionGeneration: () => 1, fetchImpl,
  }))
  await studioApi.user.putPreferences({}, 0)
  expect(new Headers(fetchImpl.mock.calls[0]![1]?.headers).get('X-Studio-User')).toBe('identity-a')
})
