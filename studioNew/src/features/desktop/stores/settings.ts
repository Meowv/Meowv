import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import { detectLocale, translate, type Locale } from '../i18n/messages'
import { DEFAULT_WALLPAPER, builtinWallpaperUrl, builtinWallpaperReference } from '../data/defaultLayout'
import { isSearchMode, type SearchMode } from '../utils/search'
import { isCloudWallpaper } from '@/features/providers/wallpaperStorage'

/**
 * Feature-local view of user-visible preferences. Bookmark data and the settings window itself are
 * owned by `@/features/settings`; this store holds the values the desktop surface reads
 * (language, wallpaper, idle lock, link mode) and the `t` translator used by every desktop component.
 * The remote hooks are injected by the app, so this feature never calls the account API itself.
 */
type Preferences = Record<string, unknown>

/**
 * User-visible settings that must survive a reload.
 *
 * Persistence goes through `ScopedStorage`, so a language or wallpaper chosen while signed out does
 * not leak into another account's namespace.
 *
 * `linkOpenMode` and `lockIdleTimeout` follow the reference preferences. Wallpaper state resolves
 * built-in identifiers and keeps URLs, legacy data URIs and scoped local asset references readable.
 */

const LOGICAL_KEY = 'settings'

/** Remote hooks injected by the app once the account session is available. */
type PreferencesGetter = (signal: AbortSignal) => Promise<Preferences>
type PreferencesSetter = (preferences: Preferences, signal: AbortSignal) => Promise<void>

/**
 * Built-in identifiers, cloud references and small HTTP(S) URLs travel in the preference document.
 * Local photos and their scoped references stay in browser storage.
 */
const MAX_REMOTE_WALLPAPER_LENGTH = 64 * 1024

function isRemoteSafeWallpaper(value: string): boolean {
  if (value.length > MAX_REMOTE_WALLPAPER_LENGTH) return false
  if (/^data:/i.test(value)) return false
  return builtinWallpaperUrl(value) !== undefined || isCloudWallpaper(value) || /^https?:\/\//i.test(value)
}

/** Options offered by the settings window; the original used the same five values plus "never". */
export const LOCK_IDLE_OPTIONS = [60, 300, 900, 1800, 0] as const
export type LinkOpenMode = 'new-tab' | 'same-tab'

interface PreferenceValues {
  language?: Locale
  backgroundImage?: string
  lockIdleTimeout?: number
  linkOpenMode?: LinkOpenMode
  searchMode?: SearchMode
}

const preferenceKeys = ['language', 'backgroundImage', 'lockIdleTimeout', 'linkOpenMode', 'searchMode'] as const
type PreferenceKey = (typeof preferenceKeys)[number]
interface PersistedSettings extends PreferenceValues {
  pendingRemote?: boolean // Records written before per-field tracking.
  pendingPreferenceKeys?: PreferenceKey[]
}

export const useSettingsStore = defineStore('settings', () => {
  const defaultLanguage = detectLocale(typeof navigator === 'undefined' ? undefined : navigator.language)
  const language = ref<Locale>(defaultLanguage)
  const backgroundImage = ref<string>(DEFAULT_WALLPAPER)
  /** Runtime-only draft from the wallpaper picker; never persisted. */
  const wallpaperPreview = ref<string | null>(null)
  const displayBackgroundImage = computed(() => wallpaperPreview.value ?? backgroundImage.value)
  const lockIdleTimeout = ref<number>(0)
  const linkOpenMode = ref<LinkOpenMode>('new-tab')
  const searchMode = ref<SearchMode>('web')
  const hydrated = ref(false)
  let storage: ScopedStorage | null = null
  let controller = new AbortController()
  let changeVersion = 0
  let pendingKeys: PreferenceKey[] = []
  let localQueue: Promise<void> = Promise.resolve()

  // Remote preferences are optional: without a session the store keeps working purely locally.
  let remoteGetter: PreferencesGetter | null = null
  let remoteSetter: PreferencesSetter | null = null
  let isRemoteAllowed: (() => boolean) | null = null
  // Writes are serialized so two rapid edits cannot land at the server out of order.
  let remoteQueue: Promise<boolean> = Promise.resolve(true)

  function bindRemote(getter: PreferencesGetter, setter: PreferencesSetter, authenticated: () => boolean): void {
    remoteGetter = getter
    remoteSetter = setter
    isRemoteAllowed = authenticated
  }

  function stopRemote(): void {
    controller.abort()
    controller = new AbortController()
    remoteQueue = Promise.resolve(true)
  }

  function canUseRemote(): boolean {
    return remoteSetter !== null && (isRemoteAllowed === null || isRemoteAllowed())
  }

  function canUseRemoteGetter(): boolean {
    return remoteGetter !== null && canUseRemote()
  }

  function values(): Required<PreferenceValues> {
    return {
      language: language.value,
      lockIdleTimeout: lockIdleTimeout.value,
      linkOpenMode: linkOpenMode.value,
      searchMode: searchMode.value,
      backgroundImage: backgroundImage.value,
    }
  }

  /** Unsafe wallpapers are written as null so stale ones are cleared. */
  function remotePayload(keys: PreferenceKey[]): Preferences {
    const wallpaper = builtinWallpaperReference(backgroundImage.value)
    const payload = {
      ...values(),
      backgroundImage: isRemoteSafeWallpaper(wallpaper) ? wallpaper : null,
    }
    return Object.fromEntries(keys.map(key => [key, payload[key]]))
  }

  async function readStorage(target: ScopedStorage | null): Promise<PersistedSettings | null> {
    await localQueue
    return target?.getJson<PersistedSettings>(LOGICAL_KEY) ?? Promise.resolve(null)
  }

  function restoreStorage(target: ScopedStorage | null, persisted: PersistedSettings | null): void {
    storage = target
    language.value = persisted?.language === 'zh' || persisted?.language === 'en' ? persisted.language : defaultLanguage
    backgroundImage.value = typeof persisted?.backgroundImage === 'string' && persisted.backgroundImage
      ? builtinWallpaperUrl(persisted.backgroundImage) ?? persisted.backgroundImage
      : DEFAULT_WALLPAPER
    wallpaperPreview.value = null
    lockIdleTimeout.value = typeof persisted?.lockIdleTimeout === 'number' && persisted.lockIdleTimeout >= 0
      ? persisted.lockIdleTimeout
      : 0
    linkOpenMode.value = persisted?.linkOpenMode === 'same-tab' ? 'same-tab' : 'new-tab'
    searchMode.value = isSearchMode(persisted?.searchMode) ? persisted.searchMode : 'web'
    const storedPendingKeys = persisted?.pendingPreferenceKeys
    pendingKeys = Array.isArray(storedPendingKeys)
      ? preferenceKeys.filter(key => storedPendingKeys.includes(key))
      : persisted?.pendingRemote === true ? preferenceKeys.filter(key => persisted[key] !== undefined) : []
    hydrated.value = true
  }

  function persist(
    change: PreferenceValues = {},
    updatePending: (keys: PreferenceKey[]) => PreferenceKey[] = (keys) => keys,
  ): Promise<boolean> {
    const target = storage
    const signal = controller.signal
    const task = localQueue.then(async () => {
      if (signal.aborted) return false
      const payload: PersistedSettings = {
        ...values(),
        ...change,
        pendingPreferenceKeys: updatePending(pendingKeys),
      }
      payload.backgroundImage = builtinWallpaperReference(payload.backgroundImage ?? DEFAULT_WALLPAPER)
      await target?.setJson(LOGICAL_KEY, payload)
      if (!signal.aborted) restoreStorage(target, payload)
      return true
    })
    localQueue = task.then(() => {}, () => {})
    return task
  }

  /**
   * Pushes the current settings to the account, if one is bound. Failures are reported as `false`
   * (never thrown), so a flaky network cannot turn into an unhandled rejection in a setter.
   */
  function pushRemote(): Promise<boolean> {
    const signal = controller.signal
    const setter = remoteSetter
    if (!setter || !canUseRemote()) return Promise.resolve(false)

    const task = remoteQueue.then(async () => {
      await localQueue
      if (signal.aborted || !canUseRemote()) return false
      if (pendingKeys.length === 0) return true
      const snapshot = remotePayload(pendingKeys)
      try {
        await setter(snapshot, signal)
        if (signal.aborted) return false
        await persist({}, keys => {
          const current = remotePayload(keys)
          return keys.filter(key => !(key in snapshot) || snapshot[key] !== current[key])
        })
        return true
      } catch {
        return false
      }
    })
    remoteQueue = task
    return task
  }

  async function saveChange(change: PreferenceValues): Promise<boolean> {
    const signal = controller.signal
    const changes = canUseRemote() ? preferenceKeys.filter(key => key in change) : []
    changeVersion++
    const saved = await persist(change, keys => [...new Set([...keys, ...changes])])
    if (!signal.aborted && pendingKeys.length > 0) void pushRemote()
    return saved
  }

  /**
   * Applies account preferences locally. Only known keys are read, each with a strict
   * type check; unknown keys and malformed values are dropped. Values are assigned straight to the
   * refs, never through the setters, which is what prevents a remote -> local -> remote loop.
   */
  async function syncFromRemote(preferences: Preferences | null | undefined): Promise<void> {
    if (!preferences || typeof preferences !== 'object') return
    const change: PreferenceValues = {}

    const remoteLanguage = preferences.language
    if (remoteLanguage === 'zh' || remoteLanguage === 'en') {
      if (language.value !== remoteLanguage) {
        change.language = remoteLanguage
      }
    }

    const remoteWallpaper = preferences.backgroundImage
    if (typeof remoteWallpaper === 'string' && isRemoteSafeWallpaper(remoteWallpaper)) {
      const resolved = builtinWallpaperUrl(remoteWallpaper) ?? remoteWallpaper
      if (backgroundImage.value !== resolved) {
        change.backgroundImage = resolved
      }
    } else if (remoteWallpaper === null && isCloudWallpaper(backgroundImage.value)) {
      change.backgroundImage = DEFAULT_WALLPAPER
    }

    const remoteIdle = preferences.lockIdleTimeout
    if (typeof remoteIdle === 'number' && Number.isFinite(remoteIdle) && remoteIdle >= 0) {
      if (lockIdleTimeout.value !== remoteIdle) {
        change.lockIdleTimeout = remoteIdle
      }
    }

    const remoteMode = preferences.linkOpenMode
    if (remoteMode === 'new-tab' || remoteMode === 'same-tab') {
      if (linkOpenMode.value !== remoteMode) {
        change.linkOpenMode = remoteMode
      }
    }

    if (isSearchMode(preferences.searchMode) && searchMode.value !== preferences.searchMode) {
      change.searchMode = preferences.searchMode
    }

    if (Object.keys(change).length > 0) await persist(change)
  }

  /** Convenience pull used after login: fetch once, apply locally, never throw. */
  async function pullRemote(refreshAfterPush = false): Promise<boolean> {
    const signal = controller.signal
    await localQueue
    if (signal.aborted) return false
    const getter = remoteGetter
    if (!getter || !canUseRemoteGetter()) return false
    if (pendingKeys.length > 0) {
      const pushed = await pushRemote()
      if (signal.aborted) return false
      if (!refreshAfterPush || !pushed || pendingKeys.length > 0) return pushed
    }
    const version = changeVersion
    try {
      const preferences = await getter(signal)
      if (signal.aborted || version !== changeVersion) return false
      await syncFromRemote(preferences)
      return true
    } catch {
      return false
    }
  }

  async function setLanguage(next: Locale): Promise<void> {
    await saveChange({ language: next })
  }

  async function setBackgroundImage(next: string): Promise<boolean> {
    return saveChange({ backgroundImage: next })
  }

  /** Shows a wallpaper candidate without writing it. Closing the picker restores the saved image. */
  function previewWallpaper(next: string | null): void {
    wallpaperPreview.value = next && next !== backgroundImage.value ? next : null
  }

  function clearWallpaperPreview(): void {
    wallpaperPreview.value = null
  }

  /** A cloud mutation already changed account preferences in the same server transaction. */
  async function adoptCloudWallpaper(next: string): Promise<boolean> {
    changeVersion++
    return persist({ backgroundImage: next }, keys => keys.filter(key => key !== 'backgroundImage'))
  }

  /** Complete earlier preference writes before an explicit upload or delete changes the cloud selection. */
  function queueCloudWallpaperMutation<T>(operation: () => Promise<T>): Promise<T> {
    const signal = controller.signal
    const task = remoteQueue.then(() => {
      signal.throwIfAborted()
      return operation()
    })
    remoteQueue = task.then(() => true, () => false)
    return task
  }

  async function setLockIdleTimeout(seconds: number): Promise<void> {
    await saveChange({ lockIdleTimeout: Math.max(0, seconds) })
  }

  async function setLinkOpenMode(mode: LinkOpenMode): Promise<void> {
    await saveChange({ linkOpenMode: mode })
  }

  async function setSearchMode(mode: SearchMode): Promise<void> {
    await saveChange({ searchMode: mode })
  }

  function t(key: string, params?: Record<string, string | number>): string {
    return translate(language.value, key, params)
  }

  return {
    language,
    backgroundImage,
    displayBackgroundImage,
    wallpaperPreview,
    lockIdleTimeout,
    linkOpenMode,
    searchMode,
    hydrated,
    readStorage,
    restoreStorage,
    stopRemote,
    bindRemote,
    pullRemote,
    setLanguage,
    setBackgroundImage,
    previewWallpaper,
    clearWallpaperPreview,
    adoptCloudWallpaper,
    queueCloudWallpaperMutation,
    setLockIdleTimeout,
    setLinkOpenMode,
    setSearchMode,
    t,
  }
})
