import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiClient, setApiClient } from '@/core/api'
import { useAuthStore } from '@/features/account'
import { useDesktopStore } from '@/features/desktop'
import type { DesktopLayout } from '@/types/desktop'
import { useSyncStore } from './sync'

const layoutWith = (id: string): DesktopLayout => ({
  pages: [[{ id, type: 'link', title: id, url: `https://example.test/${id}` }]],
  dock: [],
})

const envelope = (layout: DesktopLayout, revision: number) => ({
  revision,
  layout,
  exists: true,
  updated_at: null,
})

beforeEach(() => {
  setActivePinia(createPinia())
  useAuthStore().$patch({
    token: 'test-session',
    profile: {
      id: 'account',
      username: 'example',
      email: 'example@example.test',
      role: 'user',
      email_verified: true,
      avatar_url: null,
      created_at: '',
    },
  })
})

afterEach(() => {
  useSyncStore().stop()
  setApiClient(null)
})

function useApi(fetchImpl: typeof fetch): void {
  setApiClient(new ApiClient({ baseUrl: '/api/studio', fetchImpl }))
}

it('restores a newer cloud layout without sending an untouched local layout', async () => {
  const desktop = useDesktopStore()
  const cloud = layoutWith('cloud')
  desktop.restoreStorage(null, null)
  const fetchImpl = vi.fn(async () => Response.json(envelope(cloud, 2)))
  useApi(fetchImpl)

  await useSyncStore().start()
  expect(desktop.layout).toEqual(cloud)
  expect(desktop.syncedRevision).toBe(2)
  expect(fetchImpl).toHaveBeenCalledTimes(1)
})

it('omits retired widgets from an older server snapshot and retains its revision', async () => {
  const live = layoutWith('kept')
  const old = { ...live, dock: [{ id: 'retired', type: 'widget', title: 'Old widget', widgetType: 'stock' }] }
  const fetchImpl = vi.fn(async () => Response.json({ ...envelope(live, 5), layout: old }))
  useDesktopStore().restoreStorage(null, null)
  useApi(fetchImpl)

  await useSyncStore().start()
  expect(useDesktopStore().layout).toEqual(live)
  expect(useDesktopStore().syncedRevision).toBe(5)
  expect(fetchImpl).toHaveBeenCalledTimes(1)
})

it('serializes local writes and preserves edits made while a write is in flight', async () => {
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, { version: 2, layout: layoutWith('original'), syncedRevision: 1, pendingSync: false })
  const versions: string[] = []
  let finishFirstWrite: ((value: Response) => void) | undefined
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(envelope(layoutWith('original'), 1))
    versions.push((request?.headers as Record<string, string>)['If-Match']!)
    if (versions.length === 1) return new Promise((resolve) => { finishFirstWrite = resolve })
    return Response.json(envelope(layoutWith('second'), 3))
  })

  const sync = useSyncStore()
  await sync.start()
  desktop.replaceLayout(layoutWith('first'))
  await vi.waitFor(() => expect(finishFirstWrite).toBeTypeOf('function'))
  desktop.replaceLayout(layoutWith('second'))
  finishFirstWrite!(Response.json(envelope(layoutWith('first'), 2)))
  await vi.waitFor(() => expect(desktop.syncedRevision).toBe(3))
  expect(versions).toEqual(['"layout-1"', '"layout-2"'])
  expect(desktop.layout).toEqual(layoutWith('second'))
  expect(desktop.pendingSync).toBe(false)
})

it('keeps local edits on a stale write and handles a second revision conflict', async () => {
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, { version: 2, layout: layoutWith('original'), syncedRevision: 1, pendingSync: false })
  let cloud = envelope(layoutWith('original'), 1)
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(cloud)
    return Response.json({ error: 'Conflict', code: 'revision_conflict', current: cloud }, { status: 409 })
  })

  const sync = useSyncStore()
  await sync.start()
  cloud = envelope(layoutWith('remote'), 2)
  const local = layoutWith('offline-edit')
  desktop.replaceLayout(local)
  await vi.waitFor(() => expect(sync.status).toBe('conflict'))
  expect(desktop.layout).toEqual(local)

  cloud = envelope(layoutWith('remote-again'), 3)
  expect(await sync.resolve('merge')).toBe(false)
  expect(sync.conflict?.remote.revision).toBe(3)
  expect(desktop.layout).toEqual(local)

  expect(await sync.resolve('cloudOverwriteLocal')).toBe(true)
  expect(desktop.layout).toEqual(cloud.layout)
  expect(sync.status).toBe('saved')
})

it('ignores an old account response after its sync session stops', async () => {
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, null)
  let respond: ((value: Response) => void) | undefined
  let oldSignal: AbortSignal | null | undefined
  useApi(async (_url, request) => {
    oldSignal = request?.signal
    return new Promise((resolve) => { respond = resolve })
  })

  const sync = useSyncStore()
  const oldRequest = sync.start()
  await vi.waitFor(() => expect(respond).toBeTypeOf('function'))
  sync.stop()
  desktop.restoreStorage(null, { version: 2, layout: layoutWith('other-account') })
  respond!(Response.json(envelope(layoutWith('old-account'), 2)))
  expect(await oldRequest).toBe(false)
  expect(oldSignal?.aborted).toBe(true)
  expect(desktop.layout).toEqual(layoutWith('other-account'))
  expect(sync.status).toBe('idle')
})

it('keeps the local layout only after saving against the conflicting cloud revision', async () => {
  const desktop = useDesktopStore()
  const original = layoutWith('original')
  const local = layoutWith('local')
  const remote = envelope(layoutWith('remote'), 2)
  desktop.restoreStorage(null, { version: 2, layout: original, syncedRevision: 1, pendingSync: false })
  const writes: string[] = []
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(envelope(original, 1))
    writes.push((request?.headers as Record<string, string>)['If-Match']!)
    if (writes.length === 1) {
      return Response.json({ error: 'Conflict', code: 'revision_conflict', current: remote }, { status: 409 })
    }
    expect(JSON.parse(String(request?.body)).layout).toEqual(local)
    return Response.json(envelope(local, 3))
  })

  const sync = useSyncStore()
  await sync.start()
  desktop.replaceLayout(local)
  await vi.waitFor(() => expect(sync.status).toBe('conflict'))
  expect(await sync.resolve('localOverwriteCloud')).toBe(true)
  expect(writes).toEqual(['"layout-1"', '"layout-2"'])
  expect(desktop.layout).toEqual(local)
  expect(desktop.pendingSync).toBe(false)
})
