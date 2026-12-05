import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { setApiClient } from '@/core/api'
import { MemoryStorageAdapter } from '@/core/storage/storage'
import { useDesktopStore } from '@/features/desktop'
import { bootstrap } from './bootstrap'

afterEach(() => {
  setApiClient(null)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('restores the local desktop when the profile API takes too long', async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const reportProgress = vi.fn()
  let profileSignal: AbortSignal | null | undefined
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    if (!url.endsWith('/user/profile')) return Promise.resolve(new Response(null, { status: 503 }))
    profileSignal = options.signal
    return new Promise((_, reject) => {
      profileSignal?.addEventListener('abort', () => reject(profileSignal?.reason), { once: true })
    })
  })

  const boot = bootstrap({
    apiBaseUrl: '/api/studio',
    storageOverride: new MemoryStorageAdapter(),
    reportProgress,
  })
  await vi.advanceTimersByTimeAsync(4_999)
  expect(profileSignal?.aborted).toBe(false)
  expect(reportProgress).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)

  expect(profileSignal?.aborted).toBe(true)
  expect((await boot).scopeReady.value).toBe(true)
  expect(useDesktopStore().layout.pages[0]?.length).toBeGreaterThan(0)
  expect(reportProgress.mock.calls).toEqual([['account'], ['layout']])
})
