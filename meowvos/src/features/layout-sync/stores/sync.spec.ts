import { withSystemApps } from '@/domain/systemApps'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiClient, setApiClient } from '@/core/api'
import { useAuthStore } from '@/features/account'
import { useDesktopStore } from '@/features/desktop'
import type { DesktopLayout } from '@/domain/desktop'
import { useSyncStore } from './sync'

const layoutWith = (id: string): DesktopLayout => ({
  pages: [[{ id, type: 'link', title: id, url: `https://example.test/${id}` }]],
})

const envelope = (layout: DesktopLayout, revision: number) => ({
  revision,
  layout,
  exists: true,
  updated_at: null,
})

const emptyEnvelope = { revision: 0, layout: null, exists: false, updated_at: null }

beforeEach(() => {
  setActivePinia(createPinia())
  useAuthStore().$patch({
    status: 'authenticated',
    profile: {
      id: 'account',
      email: 'example@example.test',
      avatarRevision: 0,
      hasCustomAvatar: false,
    },
  })
})

afterEach(() => {
  useSyncStore().stop()
  setApiClient(null)
})

function useApi(fetchImpl: typeof fetch): void {
  setApiClient(new ApiClient({ baseUrl: '/api/v1/os', fetchImpl }))
}

it('imports the guest layout when the cloud has no layout yet', async () => {
  const desktop = useDesktopStore()
  const guest = layoutWith('guest')
  desktop.restoreStorage(null, null)
  const writes: { body: unknown; match: string }[] = []
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(emptyEnvelope)
    writes.push({
      body: JSON.parse(String(request?.body)).layout,
      match: (request?.headers as Record<string, string>)['If-Match']!,
    })
    return Response.json(envelope(guest, 1))
  })

  const sync = useSyncStore()
  sync.prepareGuest(guest)
  await sync.start()

  expect(writes).toEqual([{ body: guest, match: '"layout-0"' }])
  expect(desktop.layout).toEqual(withSystemApps(guest))
  expect(desktop.syncedRevision).toBe(1)
  expect(desktop.pendingSync).toBe(false)
})

it('adopts the cloud layout and drops the guest layout when the cloud already has one', async () => {
  const desktop = useDesktopStore()
  const cloud = layoutWith('cloud')
  desktop.restoreStorage(null, null)
  const fetchImpl = vi.fn(async () => Response.json(envelope(cloud, 2)))
  useApi(fetchImpl)

  const sync = useSyncStore()
  sync.prepareGuest(layoutWith('guest'))
  await sync.start()

  expect(desktop.layout).toEqual(withSystemApps(cloud))
  expect(desktop.syncedRevision).toBe(2)
  expect(fetchImpl).toHaveBeenCalledTimes(1)
})

it('restores a legacy cloud media widget and syncs new size and style with the next edit', async () => {
  const desktop = useDesktopStore()
  const cloud: DesktopLayout = { pages: [[{
    id: 'radio', type: 'widget', title: 'Radio', widgetType: 'radio', widgetSize: 'mini',
  }]] }
  const writes: DesktopLayout[] = []
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(envelope(cloud, 1))
    const next = JSON.parse(String(request?.body)).layout
    writes.push(next)
    return Response.json(envelope(next, 2))
  })

  await useSyncStore().start()
  expect(desktop.layout.pages.flat().find(({ id }) => id === 'radio')?.widgetSize).toBe('medium')
  desktop.updateWidgetConfig('radio', { widgetType: 'radio', variant: 'waveform' })
  await vi.waitFor(() => expect(writes[0]?.pages.flat().find(({ id }) => id === 'radio')).toMatchObject({
    widgetSize: 'medium', widgetConfig: { widgetType: 'radio', variant: 'waveform' },
  }))
})

it('keeps the account layout ahead of the guest layout when the cloud is empty', async () => {
  const desktop = useDesktopStore()
  const account = layoutWith('account')
  desktop.restoreStorage(null, { layout: account, syncedRevision: null, pendingSync: true })
  const writes: unknown[] = []
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(emptyEnvelope)
    writes.push(JSON.parse(String(request?.body)).layout)
    return Response.json(envelope(account, 1))
  })

  const sync = useSyncStore()
  sync.prepareGuest(layoutWith('guest'))
  await sync.start()

  expect(writes).toEqual([withSystemApps(account)])
  expect(desktop.layout).toEqual(withSystemApps(account))
})

it('restores a newer cloud layout without sending an untouched local layout', async () => {
  const desktop = useDesktopStore()
  const cloud = layoutWith('cloud')
  desktop.restoreStorage(null, null)
  const fetchImpl = vi.fn(async () => Response.json(envelope(cloud, 2)))
  useApi(fetchImpl)

  await useSyncStore().start()
  expect(desktop.layout).toEqual(withSystemApps(cloud))
  expect(desktop.syncedRevision).toBe(2)
  expect(fetchImpl).toHaveBeenCalledTimes(1)
})

it('serializes local writes and preserves edits made while a write is in flight', async () => {
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, { layout: layoutWith('original'), syncedRevision: 1, pendingSync: false })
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
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('second')))
  expect(desktop.pendingSync).toBe(false)
})

it('keeps local edits on a stale write and handles a second revision conflict', async () => {
  const desktop = useDesktopStore()
  desktop.restoreStorage(null, { layout: layoutWith('original'), syncedRevision: 1, pendingSync: false })
  let cloud = envelope(layoutWith('original'), 1)
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(cloud)
    return Response.json({ title: 'Conflict', status: 409, code: 'revision_conflict', current: cloud }, { status: 409 })
  })

  const sync = useSyncStore()
  await sync.start()
  cloud = envelope(layoutWith('remote'), 2)
  const local = layoutWith('offline-edit')
  desktop.replaceLayout(local)
  await vi.waitFor(() => expect(sync.status).toBe('conflict'))
  expect(desktop.layout).toEqual(withSystemApps(local))

  cloud = envelope(layoutWith('remote-again'), 3)
  expect(await sync.resolve('localOverwriteCloud')).toBe(false)
  expect(sync.conflict?.remote.revision).toBe(3)
  expect(desktop.layout).toEqual(withSystemApps(local))

  expect(await sync.resolve('cloudOverwriteLocal')).toBe(true)
  expect(desktop.layout).toEqual(withSystemApps(cloud.layout!))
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
  desktop.restoreStorage(null, { layout: layoutWith('other-account') })
  respond!(Response.json(envelope(layoutWith('old-account'), 2)))
  expect(await oldRequest).toBe(false)
  expect(oldSignal?.aborted).toBe(true)
  expect(desktop.layout).toEqual(withSystemApps(layoutWith('other-account')))
  expect(sync.status).toBe('idle')
})

it('keeps the local layout only after saving against the conflicting cloud revision', async () => {
  const desktop = useDesktopStore()
  const original = layoutWith('original')
  const local = layoutWith('local')
  const remote = envelope(layoutWith('remote'), 2)
  desktop.restoreStorage(null, { layout: original, syncedRevision: 1, pendingSync: false })
  const writes: string[] = []
  useApi(async (_url, request) => {
    if (request?.method === 'GET') return Response.json(envelope(original, 1))
    writes.push((request?.headers as Record<string, string>)['If-Match']!)
    if (writes.length === 1) {
      return Response.json({ title: 'Conflict', status: 409, code: 'revision_conflict', current: remote }, { status: 409 })
    }
    expect(JSON.parse(String(request?.body)).layout).toEqual(withSystemApps(local))
    return Response.json(envelope(local, 3))
  })

  const sync = useSyncStore()
  await sync.start()
  desktop.replaceLayout(local)
  await vi.waitFor(() => expect(sync.status).toBe('conflict'))
  expect(await sync.resolve('localOverwriteCloud')).toBe(true)
  expect(writes).toEqual(['"layout-1"', '"layout-2"'])
  expect(desktop.layout).toEqual(withSystemApps(local))
  expect(desktop.pendingSync).toBe(false)
})
