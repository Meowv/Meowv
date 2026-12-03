import { defaultT } from '@/i18n'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError, studioApi } from '@/core/api'
import type { SyncConflict, SyncStrategy } from '../sync/types'
import type { RemoteLayout } from '@/core/api/types'
import { withSettingsApp } from '@/domain/systemApps'
import type { DesktopLayout } from '@/domain/desktop'
import { useAuthStore } from '@/features/account'
import { useDesktopStore } from '@/features/desktop'
import { allItems, cloneLayout } from '@/features/desktop'
import { layoutsEqual } from '../sync/normalize'

const DEBOUNCE_MS = 250

type SyncStatus = 'idle' | 'syncing' | 'saved' | 'conflict' | 'error'

interface SyncSession {
  controller: AbortController
  queue: Promise<unknown>
  hasRead: boolean
}

export const useSyncStore = defineStore('sync', () => {
  const auth = useAuthStore()
  const desktop = useDesktopStore()
  const status = ref<SyncStatus>('idle')
  const error = ref<string | null>(null)
  const conflict = ref<SyncConflict | null>(null)
  const resolving = ref(false)
  const enabled = computed(() => auth.isAuthenticated)

  let session: SyncSession | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopMutations: (() => void) | null = null

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function enqueue(operation: (active: SyncSession) => Promise<boolean>): Promise<boolean> {
    const active = session
    if (!active) return Promise.resolve(false)

    const { signal } = active.controller
    const result = active.queue.then(async () => {
      if (signal.aborted || !enabled.value) return false
      try {
        return await operation(active)
      } catch (cause) {
        if (!signal.aborted) saveError(cause)
        return false
      }
    })
    active.queue = result
    return result
  }

  function setConflict(remote: RemoteLayout): void {
    conflict.value = {
      local: cloneLayout(desktop.layout),
      remote,
      localCount: allItems(desktop.layout).length,
      remoteCount: remote.layout ? allItems(remote.layout).length : 0,
    }
    status.value = 'conflict'
  }

  function saveError(cause: unknown): void {
    const stale = cause instanceof ApiError && cause.status === 409 && cause.code === 'revision_conflict'
    const current = stale ? (cause.body as { current?: RemoteLayout } | undefined)?.current : undefined
    if (current?.layout) {
      setConflict(current)
      error.value = null
      return
    }
    status.value = conflict.value ? 'conflict' : 'error'
    error.value = defaultT('sync.error')
  }

  function acceptSaved(envelope: RemoteLayout, saved: DesktopLayout): void {
    desktop.acknowledgeSync(envelope.revision, saved)
    conflict.value = null
    error.value = null
    status.value = 'saved'
  }

  async function write(
    active: SyncSession,
    layout: DesktopLayout,
    revision: number,
    replaceLocal = false,
  ): Promise<boolean> {
    const { signal } = active.controller
    const before = desktop.layout
    status.value = 'syncing'
    error.value = null
    await desktop.flush()
    if (signal.aborted) return false
    const envelope = await studioApi.layout.put(layout, revision, signal)
    if (signal.aborted) return false
    const replaced = replaceLocal && desktop.layout === before
    if (replaced) desktop.replaceLayout(layout, 'sync')
    acceptSaved(envelope, replaced ? desktop.layout : layout)
    return true
  }

  async function read(active: SyncSession): Promise<boolean> {
    if (resolving.value || conflict.value) return false

    const { signal } = active.controller
    status.value = 'syncing'
    error.value = null
    const remote = await studioApi.layout.get(signal)
    if (signal.aborted) return false
    active.hasRead = true

    if (!remote.exists) {
      if (desktop.pendingSync) return write(active, desktop.layout, remote.revision)
      acceptSaved(remote, desktop.layout)
      return true
    }
    if (!remote.layout) throw new Error(defaultT('sync.incompleteLayout'))

    if (layoutsEqual(desktop.layout, withSettingsApp(remote.layout))) {
      acceptSaved(remote, desktop.layout)
      return true
    }
    if (!desktop.pendingSync) {
      desktop.replaceLayout(remote.layout, 'sync')
      acceptSaved(remote, desktop.layout)
      return true
    }
    if (desktop.syncedRevision === remote.revision) {
      return write(active, desktop.layout, remote.revision)
    }

    setConflict(remote)
    return false
  }

  function pull(): Promise<boolean> {
    return enqueue(read)
  }

  function pushNow(): Promise<boolean> {
    clearTimer()
    return enqueue((active) => {
      if (conflict.value || resolving.value || !desktop.pendingSync) return Promise.resolve(false)
      if (!active.hasRead || desktop.syncedRevision === null) return read(active)
      return write(active, desktop.layout, desktop.syncedRevision)
    })
  }

  function schedulePush(): void {
    if (conflict.value || !enabled.value) return
    clearTimer()
    timer = setTimeout(() => void pushNow(), DEBOUNCE_MS)
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') void pushNow()
    else void pull()
  }

  function onOnline(): void {
    void pull()
  }

  function start(): Promise<boolean> {
    if (session || !enabled.value) return Promise.resolve(false)
    session = { controller: new AbortController(), queue: Promise.resolve(), hasRead: false }
    stopMutations = desktop.onMutation(({ reason }) => {
      if (reason !== 'sync') schedulePush()
    })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', pushNow)
    window.addEventListener('online', onOnline)
    return pull()
  }

  function resolve(strategy: SyncStrategy): Promise<boolean> {
    if (!session || resolving.value || !conflict.value) return Promise.resolve(false)
    resolving.value = true
    clearTimer()
    const signal = session.controller.signal
    return enqueue(async (active) => {
      const current = conflict.value
      const remoteLayout = current?.remote.layout
      if (!current || !remoteLayout) return false
      if (strategy === 'cloudOverwriteLocal') {
        desktop.replaceLayout(remoteLayout, 'sync')
        acceptSaved(current.remote, desktop.layout)
        return true
      }

      return write(active, desktop.layout, current.remote.revision)
    }).finally(() => {
      if (!signal.aborted) resolving.value = false
    })
  }

  function importGuest(layout: DesktopLayout, revision: number): Promise<boolean> {
    return enqueue((active) => write(active, cloneLayout(layout), revision, true))
  }

  function stop(): void {
    session?.controller.abort()
    session = null
    clearTimer()
    stopMutations?.()
    stopMutations = null
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', pushNow)
    window.removeEventListener('online', onOnline)
    conflict.value = null
    error.value = null
    resolving.value = false
    status.value = 'idle'
  }

  return { status, error, conflict, resolving, start, stop, pull, resolve, importGuest }
})
