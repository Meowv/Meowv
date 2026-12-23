import { afterEach, expect, it, vi } from 'vitest'
import { ApiClient, resolveApiBaseUrl, setApiClient } from './client'
import { meowvOSApi } from './endpoints'

afterEach(() => setApiClient(null))

it('requires a version when replacing preferences', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ preferences: {} }))
  setApiClient(new ApiClient({ baseUrl: '/api/v1', getSessionGeneration: () => 1, fetchImpl }))
  await meowvOSApi.user.putPreferences({ language: 'zh' }, 2)
  expect(fetchImpl.mock.calls[0]).toEqual(['/api/v1/os/workspace/preferences/current', expect.objectContaining({
    method: 'PUT', headers: expect.objectContaining({ 'If-Match': '"preferences-2"' }), body: JSON.stringify({ preferences: { language: 'zh' } }),
  })])
})

it('drops optional responses that belong to a replaced session', async () => {
  let generation = 1
  const client = new ApiClient({
    baseUrl: '/api/v1',
    getSessionGeneration: () => generation,
    fetchImpl: async () => {
      generation = 2
      return Response.json({ items: [], nextCursor: null, partial: false, warnings: [] })
    },
  })
  await expect(client.get('/music/catalog/search?q=a', { mode: 'optional' })).rejects.toMatchObject({
    name: 'StaleSessionError',
  })
})

it('parses authenticated image errors using Problem Details', async () => {
  const unauthorized = vi.fn()
  const client = new ApiClient({
    baseUrl: '/api/v1',
    getSessionGeneration: () => 1, onUnauthorized: unauthorized,
    fetchImpl: async () =>
      Response.json({ title: 'Session expired', status: 401, code: 'unauthorized', traceId: 'avatar-request' }, { status: 401 }),
  })
  await expect(client.getBlob('/identity/users/me/avatar')).rejects.toMatchObject({
    status: 401,
    code: 'unauthorized',
  })
  expect(unauthorized).toHaveBeenCalledOnce()
})

it('keeps the request timeout active until the binary response body finishes', async () => {
  const client = new ApiClient({
    baseUrl: '/api/v1',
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
  await expect(client.getBlob('/identity/users/me/avatar')).rejects.toMatchObject({
    status: 0,
    code: 'timeout',
  })
})

it('uses the platform prefix once and keeps the host health path separate', async () => {
  const fetchImpl = vi.fn(async () => Response.json({ status: 'healthy' }))
  setApiClient(new ApiClient({
    baseUrl: resolveApiBaseUrl('http://localhost:4002/api/v1/'),
    getSessionGeneration: () => 1, fetchImpl,
  }))

  await meowvOSApi.health()
  await meowvOSApi.auth.challenge('example@example.com')
  await meowvOSApi.auth.verify('challenge', '123456')
  await meowvOSApi.layout.get()

  expect(fetchImpl.mock.calls).toEqual([
    ['http://localhost:4002/api/v1/system/health/live', expect.objectContaining({ method: 'GET' })],
    ['http://localhost:4002/api/v1/identity/email-challenges', expect.objectContaining({ method: 'POST', credentials: 'omit' })],
    ['http://localhost:4002/api/v1/identity/sessions', expect.objectContaining({
      method: 'POST', credentials: 'same-origin', body: JSON.stringify({ challengeId: 'challenge', code: '123456' }),
    })],
    ['http://localhost:4002/api/v1/os/workspace/layouts/current', expect.objectContaining({ method: 'GET' })],
  ])
})

it('resends verification anonymously by email', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ message: 'sent' }))
  setApiClient(new ApiClient({ baseUrl: '/api/v1', getSessionGeneration: () => 1, fetchImpl }))

  await meowvOSApi.auth.challenge('user@example.com')

  expect(fetchImpl).toHaveBeenCalledOnce()
  const [url, options] = fetchImpl.mock.calls[0]!
  expect(url).toBe('/api/v1/identity/email-challenges')
  expect(options?.method).toBe('POST')
  expect(options?.body).toBe(JSON.stringify({ email: 'user@example.com' }))
  expect(new Headers(options?.headers).has('Authorization')).toBe(false)
})

it('ends the current session with DELETE', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }))
  setApiClient(new ApiClient({ baseUrl: '/api/v1', fetchImpl }))

  await meowvOSApi.auth.logout()

  expect(fetchImpl).toHaveBeenCalledExactlyOnceWith('/api/v1/identity/sessions/current', expect.objectContaining({
    method: 'DELETE', credentials: 'same-origin', body: undefined,
  }))
})

it('replaces the current avatar with PUT and multipart data', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }))
  setApiClient(new ApiClient({ baseUrl: '/api/v1', fetchImpl }))
  const file = new File(['avatar'], 'avatar.png', { type: 'image/png' })

  await meowvOSApi.user.uploadAvatar(file)

  expect(fetchImpl).toHaveBeenCalledExactlyOnceWith('/api/v1/identity/users/me/avatar', expect.objectContaining({
    method: 'PUT', credentials: 'same-origin', body: expect.any(FormData),
  }))
  const [, options] = fetchImpl.mock.calls[0]!
  expect((options?.body as FormData).get('file')).toBe(file)
  expect(new Headers(options?.headers).has('Content-Type')).toBe(false)
})

it('clears only the current session when the server rejects it', async () => {
  let generation = 1
  const onUnauthorized = vi.fn()
  const client = new ApiClient({
    baseUrl: '/api/v1',
    getSessionGeneration: () => generation,
    onUnauthorized,
    fetchImpl: async () => Response.json({ title: 'Unauthorized', status: 401, code: 'unauthorized' }, { status: 401 }),
  })
  setApiClient(client)

  await expect(meowvOSApi.auth.verify('challenge', '123456')).rejects.toMatchObject({ status: 401 })
  const staleRequest = meowvOSApi.user.profile()
  generation = 2
  // 旧会话的迟到响应直接丢弃，不会触发账户清理。
  await expect(staleRequest).rejects.toMatchObject({ name: 'StaleSessionError' })
  expect(onUnauthorized).not.toHaveBeenCalled()

  await expect(meowvOSApi.user.profile()).rejects.toMatchObject({ status: 401 })
  expect(onUnauthorized).toHaveBeenCalledTimes(1)
})

it('reads the public catalog through the new API without sending the session token', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ categories: [], sites: [], results: [] }))
  const client = new ApiClient({ baseUrl: '/api/v1', getSessionGeneration: () => 1, fetchImpl })
  setApiClient(client)
  const controller = new AbortController()

  await meowvOSApi.catalog.categories(controller.signal)
  await meowvOSApi.catalog.sites('category/id', controller.signal)
  await meowvOSApi.catalog.search('  AI & 搜索  ', 30, controller.signal)

  expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/os/catalog/categories',
    '/api/v1/os/catalog/categories/category%2Fid/sites',
    '/api/v1/os/catalog/sites/search?q=AI%20%26%20%E6%90%9C%E7%B4%A2&limit=30',
  ])
  for (const [, options] of fetchImpl.mock.calls) {
    expect(new Headers(options?.headers).has('Authorization')).toBe(false)
    expect(options?.signal).toBeInstanceOf(AbortSignal)
  }
  expect(meowvOSApi.catalog.faviconBaseUrl()).toBe('/api/v1/os/catalog/favicons?size=64')
})

it('requests weather through the public MeowvOS API with the city, language and unit', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ temperature: 32 }))
  setApiClient(new ApiClient({ baseUrl: '/api/v1', getSessionGeneration: () => 1, fetchImpl }))
  await expect(meowvOSApi.weather.get('  北京 & 周边  ', 'zh', 'F')).resolves.toEqual({ temperature: 32 })
  await meowvOSApi.weather.get('  ', 'en', 'C')
  await meowvOSApi.weather.get({ id: 2, name: 'Paris', latitude: 33.66, longitude: -95.56, countryCode: 'US' }, 'zh', 'C')
  await meowvOSApi.weather.searchLocations(' 武汉 ', 'zh')

  const requests = fetchImpl.mock.calls.map(([url, options]) => ({
    query: Object.fromEntries(new URL(String(url), 'http://test.local').searchParams),
    path: new URL(String(url), 'http://test.local').pathname,
    authorization: new Headers(options?.headers).get('Authorization'),
  }))
  expect(requests).toEqual([
    { path: '/api/v1/os/weather', query: { city: '北京 & 周边', lang: 'zh', unit: 'F' }, authorization: null },
    { path: '/api/v1/os/weather', query: { lang: 'en', unit: 'C' }, authorization: null },
    { path: '/api/v1/os/weather', query: { lang: 'zh', unit: 'C', latitude: '33.66', longitude: '-95.56', name: 'Paris', countryCode: 'US' }, authorization: null },
    { path: '/api/v1/os/weather/locations', query: { q: '武汉', lang: 'zh' }, authorization: null },
  ])
})

it('requests the Weibo feed anonymously through the MeowvOS API', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ items: [] }))
  setApiClient(new ApiClient({ baseUrl: '/api/v1', getSessionGeneration: () => 1, fetchImpl }))
  await meowvOSApi.weibo.hot()
  expect(fetchImpl.mock.calls.map(([url, options]) => [
    url, new Headers(options?.headers).has('Authorization'),
  ])).toEqual([
    ['/api/v1/os/trending/weibo', false],
  ])
})

it('requests the Bing daily wallpaper anonymously through the MeowvOS API', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ url: 'https://www.bing.com/th?id=today', date: '2026-12-05', fetchedAt: 1 }))
  setApiClient(new ApiClient({ baseUrl: '/api/v1', getSessionGeneration: () => 1, fetchImpl }))
  await expect(meowvOSApi.wallpaper.bingDaily()).resolves.toEqual({ url: 'https://www.bing.com/th?id=today', date: '2026-12-05', fetchedAt: 1 })
  expect(fetchImpl.mock.calls.map(([url, options]) => [
    url, new Headers(options?.headers).has('Authorization'),
  ])).toEqual([
    ['/api/v1/os/wallpapers/bing', false],
  ])
})

it('binds writes to the displayed user so another tab changing the cookie cannot mix identities', async () => {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ revision: 1, preferences: {} }))
  setApiClient(new ApiClient({
    baseUrl: '/api/v1', getUserId: () => 'identity-a', getSessionGeneration: () => 1, fetchImpl,
  }))
  await meowvOSApi.user.putPreferences({}, 0)
  expect(new Headers(fetchImpl.mock.calls[0]![1]?.headers).get('X-Meowv-User')).toBe('identity-a')
})

it('uses authenticated same-origin WebRTC capability, offer, heartbeat, and release endpoints', async () => {
  const ticket = 'rt_' + 'a'.repeat(43);
  const sdp = 'v=0\r\ns=sample\r\n';
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        transport: 'auto',
        webRtcAvailable: true,
        fastHlsEnabled: true,
        iceServers: [{ urls: ['stun:example.invalid:3478'] }],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        type: 'answer',
        sdp,
        ticket,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        status: 'preparing',
        audioAvailable: false,
      }),
    )
    .mockResolvedValueOnce(Response.json({ status: 'ready', audioAvailable: true }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  setApiClient(
    new ApiClient({ baseUrl: location.origin + '/api/v1', fetchImpl, getUserId: () => 'user' }),
  );
  const signal = new AbortController().signal;
  await expect(meowvOSApi.camera.capabilities(signal)).resolves.toMatchObject({
    webRtcAvailable: true,
    fastHlsEnabled: true,
  });
  const rtc = await meowvOSApi.camera.startWebRtc({
    deviceFingerprint: '012345abcdef',
    type: 'offer',
    sdp,
  });
  await expect(rtc.heartbeat(signal)).resolves.toEqual({ status: 'ready', audioAvailable: true });
  await rtc.release();
  expect(
    fetchImpl.mock.calls.map(([url, options]) => [
      new URL(String(url)).pathname,
      options?.method,
      options?.credentials,
    ]),
  ).toEqual([
    ['/api/v1/camera/playback-capabilities', 'GET', 'same-origin'],
    ['/api/v1/camera/webrtc-sessions', 'POST', 'same-origin'],
    ['/api/v1/camera/webrtc-sessions/' + ticket + '/heartbeat', 'POST', 'same-origin'],
    ['/api/v1/camera/webrtc-sessions/' + ticket, 'DELETE', 'same-origin'],
  ]);
});

it('rejects unsafe RTC API origins, ICE locations and ticket paths', async () => {
  const fetchImpl = vi.fn<typeof fetch>();
  setApiClient(new ApiClient({ baseUrl: 'https://external.invalid/api/v1', fetchImpl }));
  await expect(meowvOSApi.camera.capabilities(new AbortController().signal)).rejects.toThrow(
    'Invalid camera API origin',
  );
  expect(fetchImpl).not.toHaveBeenCalled();
  setApiClient(new ApiClient({ baseUrl: location.origin + '/api/v1', fetchImpl }));
  fetchImpl.mockResolvedValueOnce(
    Response.json({
      transport: 'auto',
      webRtcAvailable: true,
      iceServers: [{ urls: ['https://external.invalid'] }],
    }),
  );
  await expect(meowvOSApi.camera.capabilities(new AbortController().signal)).rejects.toThrow(
    'Invalid playback capabilities',
  );
  fetchImpl.mockResolvedValueOnce(
    Response.json({
      ticket: '../../users/me',
      type: 'answer',
      sdp: 'v=0\r\n',
      expiresAt: '2027-01-01',
      status: 'ready',
      audioAvailable: false,
    }),
  );
  await expect(
    meowvOSApi.camera.startWebRtc({
      deviceFingerprint: '012345abcdef',
      type: 'offer',
      sdp: 'v=0\r\n',
    }),
  ).rejects.toThrow('Invalid RTC ticket');
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it('keeps the longer RTC signaling timeout scoped to a single request', async () => {
  vi.useFakeTimers();
  try {
    const client = new ApiClient({
      baseUrl: '/api/v1',
      timeoutMs: 10,
      fetchImpl: async (_url, options) =>
        new Promise<Response>((resolve, reject) => {
          const timer = setTimeout(() => resolve(Response.json({ ok: true })), 30);
          options?.signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(new DOMException('Aborted', 'AbortError'));
            },
            { once: true },
          );
        }),
    });
    const signaling = client.post('/camera/webrtc-sessions', {}, { timeoutMs: 45 });
    await vi.advanceTimersByTimeAsync(30);
    await expect(signaling).resolves.toMatchObject({ data: { ok: true } });
    const normal = expect(client.get('/camera/devices')).rejects.toMatchObject({ code: 'timeout' });
    await vi.advanceTimersByTimeAsync(10);
    await normal;
  } finally {
    vi.useRealTimers();
  }
});
