import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError, studioApi } from '@/core/api'
import type { RemoteLayout, SyncConflict, SyncStrategy } from '@/core/api/types'
import type { DesktopItem, DesktopLayout } from '@/types/desktop'
import { useAuthStore } from '@/features/account'
import { useDesktopStore } from '@/features/desktop'
import { normalizeRemoteLayout, serializeLayoutForWire } from '@/features/layout-sync/sync/normalize'

/**
 * Layout sync against the studio account API.
 *
 * A failed GET is a visible error state, never "no cloud data" — that assumption used to replace
 * the user's desktop with an empty one. A missing record is an explicit first upload of the local
 * layout. A stale write surfaces a three-way conflict with both item counts instead of silently
 * destroying either side.
 */

const DEBOUNCE_MS = 250

export type SyncStatus = 'idle' | 'syncing' | 'saved' | 'conflict' | 'error' | 'disabled'

function* walk(items: DesktopItem[]): Generator<DesktopItem> {
  for (const item of items) {
    yield item
    if (item.children) yield* walk(item.children)
  }
}

function allItems(layout: DesktopLayout): DesktopItem[] {
  return [...walk(layout.pages.flat()), ...walk(layout.dock)]
}

function countItems(layout: DesktopLayout | null): number {
  return layout ? allItems(layout).length : 0
}

function cloneLayout(layout: DesktopLayout): DesktopLayout {
  return JSON.parse(JSON.stringify(layout)) as DesktopLayout
}

export const useSyncStore = defineStore('sync', () => {
  const auth = useAuthStore()
  const desktop = useDesktopStore()

  const status = ref<SyncStatus>('idle')
  const error = ref<string | null>(null)
  const revision = ref(0)
  const lastSyncedAt = ref<string | null>(null)
  const conflict = ref<SyncConflict | null>(null)

  const enabled = computed(() => auth.isAuthenticated)
  const hasConflict = computed(() => conflict.value !== null)

  let timer: ReturnType<typeof setTimeout> | null = null
  let applying = false
  let started = false
  let stopMutations: (() => void) | null = null

  function tag(): string {
    return `layout-${revision.value}`
  }

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  /** Pure merge: keep the cloud order, append items that only exist locally. */
  function mergeLayouts(remote: DesktopLayout, local: DesktopLayout): DesktopLayout {
    const merged = cloneLayout(remote)
    if (merged.pages.length === 0) merged.pages.push([])

    const existing = new Set(allItems(merged).map((item) => item.id))
    for (const item of allItems(local)) {
      if (!existing.has(item.id)) {
        merged.pages[0]!.push(JSON.parse(JSON.stringify(item)) as DesktopItem)
        existing.add(item.id)
      }
    }
    return merged
  }

  /** PUT through studioApi, which sets `If-Match: layout-N` itself. */
  async function putLayout(layout: DesktopLayout, expected: number): Promise<RemoteLayout> {
    return studioApi.layout.put(serializeLayoutForWire(layout), expected)
  }

  function acceptSaved(envelope: RemoteLayout): void {
    revision.value = envelope.revision
    lastSyncedAt.value = envelope.updated_at
    status.value = 'saved'
    error.value = null
  }

  function conflictFrom(body: unknown, local: DesktopLayout): SyncConflict | null {
    const remote = (body as { current?: RemoteLayout } | undefined)?.current
    if (!remote?.layout) return null
    const normalized = normalizeRemoteLayout(remote)
    return {
      local: cloneLayout(local),
      remote: normalized,
      localCount: countItems(local),
      remoteCount: countItems(normalized.layout),
    }
  }

  function isRevisionConflict(cause: unknown): boolean {
    return (
      cause instanceof ApiError &&
      cause.status === 409 &&
      (cause.code === 'revision_conflict' ||
        (cause.body as { code?: string } | undefined)?.code === 'revision_conflict')
    )
  }

  async function pushNow(): Promise<boolean> {
    clearTimer()
    if (!started || !enabled.value || conflict.value || applying) return false
    if (!desktop.hydrated) return false

    status.value = 'syncing'
    try {
      const envelope = await putLayout(desktop.layout, revision.value)
      acceptSaved(envelope)
      return true
    } catch (cause) {
      if (isRevisionConflict(cause)) {
        const next = conflictFrom((cause as ApiError).body, desktop.layout)
        if (next) {
          conflict.value = next
          status.value = 'conflict'
          error.value = (cause as ApiError).message
          return false
        }
      }
      status.value = 'error'
      error.value = cause instanceof Error ? cause.message : '同步失败'
      return false
    }
  }

  function schedulePush(): void {
    if (!started || !enabled.value || conflict.value || applying) return
    clearTimer()
    timer = setTimeout(() => void pushNow(), DEBOUNCE_MS)
  }

  async function pull(): Promise<void> {
    if (!enabled.value) {
      status.value = 'disabled'
      return
    }

    status.value = 'syncing'
    error.value = null
    try {
      // Normalise the server's inline [JsonExtensionData] keys into nested unknownFields *before*
      // any comparison or desktop replacement.
      const remote = normalizeRemoteLayout(await studioApi.layout.get())
      revision.value = remote.revision
      lastSyncedAt.value = remote.updated_at

      if (!remote.exists || !remote.layout) {
        // First sign-in: upload what the user already arranged locally rather than clearing it.
        const envelope = await putLayout(desktop.layout, 0)
        acceptSaved(envelope)
        return
      }

      const localJson = JSON.stringify(desktop.layout)
      const remoteJson = JSON.stringify(remote.layout)
      if (localJson === remoteJson) {
        status.value = 'saved'
        conflict.value = null
        return
      }

      // Never pick a winner silently. The user decides which side survives.
      conflict.value = {
        local: cloneLayout(desktop.layout),
        remote,
        localCount: countItems(desktop.layout),
        remoteCount: countItems(remote.layout),
      }
      status.value = 'conflict'
    } catch (cause) {
      // A GET failure is an error, not an empty cloud layout. The desktop is left untouched.
      status.value = 'error'
      error.value = cause instanceof Error ? cause.message : '同步失败'
    }
  }

  async function start(): Promise<void> {
    if (started) return
    started = true
    stopMutations = desktop.onMutation(() => schedulePush())
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('beforeunload', onUnload)
    await pull()
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') void pushNow()
    else void pull()
  }

  function onUnload(): void {
    if (timer !== null) void pushNow()
  }

  async function resolve(strategy: SyncStrategy): Promise<boolean> {
    const current = conflict.value
    if (!current?.remote.layout) return false
    clearTimer()

    applying = true
    try {
      if (strategy === 'cloudOverwriteLocal') {
        desktop.replaceLayout(current.remote.layout, 'sync')
        acceptSaved(current.remote)
      } else if (strategy === 'merge') {
        const merged = mergeLayouts(current.remote.layout, current.local)
        desktop.replaceLayout(merged, 'sync')
        acceptSaved(await putLayout(merged, current.remote.revision))
      } else {
        acceptSaved(await putLayout(current.local, current.remote.revision))
      }
      conflict.value = null
      status.value = 'saved'
      return true
    } catch (cause) {
      // Another device won again; re-open the conflict with its latest revision.
      if (isRevisionConflict(cause)) {
        const next = conflictFrom((cause as ApiError).body, desktop.layout)
        if (next) conflict.value = next
      }
      status.value = 'error'
      error.value = cause instanceof Error ? cause.message : '同步失败'
      return false
    } finally {
      applying = false
    }
  }

  function stop(): void {
    clearTimer()
    if (stopMutations) stopMutations()
    stopMutations = null
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('beforeunload', onUnload)
    started = false
    conflict.value = null
    status.value = 'idle'
    revision.value = 0
  }

  return {
    status,
    error,
    revision,
    lastSyncedAt,
    conflict,
    enabled,
    hasConflict,
    tag,
    start,
    stop,
    pull,
    pushNow,
    resolve,
    mergeLayouts,
  }
})
