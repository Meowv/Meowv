import { defineStore } from 'pinia'
import { ref } from 'vue'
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
export type Preferences = Record<string, unknown>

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
export type PreferencesGetter = (signal: AbortSignal) => Promise<Preferences>
export type PreferencesSetter = (preferences: Preferences, signal: AbortSignal) => Promise<void>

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
export type LockIdleSeconds = (typeof LOCK_IDLE_OPTIONS)[number]

export type LinkOpenMode = 'new-tab' | 'same-tab'

interface PersistedSettings {
  language?: Locale
  backgroundImage?: string
  lockIdleTimeout?: number
  linkOpenMode?: LinkOpenMode
  searchMode?: SearchMode
  pendingRemote?: boolean
}

export const useSettingsStore = defineStore('settings', () => {
  const defaultLanguage = detectLocale(typeof navigator === 'undefined' ? undefined : navigator.language)
  const language = ref<Locale>(defaultLanguage)
  const backgroundImage = ref<string>(DEFAULT_WALLPAPER)
  const lockIdleTimeout = ref<number>(0)
  const linkOpenMode = ref<LinkOpenMode>('new-tab')
  const searchMode = ref<SearchMode>('web')
  const hydrated = ref(false)
  let storage: ScopedStorage | null = null
  let controller = new AbortController()
  let changeVersion = 0
  let pendingRemote = false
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

  /** Builds the account payload. Unsafe wallpapers are written as null so stale ones are cleared. */
  function remotePayload(): Preferences {
    const wallpaper = builtinWallpaperReference(backgroundImage.value)
    return {
      language: language.value,
      lockIdleTimeout: lockIdleTimeout.value,
      linkOpenMode: linkOpenMode.value,
      searchMode: searchMode.value,
      backgroundImage: isRemoteSafeWallpaper(wallpaper) ? wallpaper : null,
    }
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
    lockIdleTimeout.value = typeof persisted?.lockIdleTimeout === 'number' && persisted.lockIdleTimeout >= 0
      ? persisted.lockIdleTimeout
      : 0
    linkOpenMode.value = persisted?.linkOpenMode === 'same-tab' ? 'same-tab' : 'new-tab'
    searchMode.value = isSearchMode(persisted?.searchMode) ? persisted.searchMode : 'web'
    pendingRemote = persisted?.pendingRemote === true
    hydrated.value = true
  }

  function persist(change: Partial<PersistedSettings> = {}): Promise<boolean> {
    const target = storage
    const signal = controller.signal
    const task = localQueue.then(async () => {
      if (signal.aborted) return false
      const payload: PersistedSettings = {
        language: language.value,
        backgroundImage: backgroundImage.value,
        lockIdleTimeout: lockIdleTimeout.value,
        linkOpenMode: linkOpenMode.value,
        searchMode: searchMode.value,
        pendingRemote,
        ...change,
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
      if (!pendingRemote) return true
      const version = changeVersion
      try {
        await setter(remotePayload(), signal)
        if (signal.aborted) return false
        if (version === changeVersion) {
          pendingRemote = false
          await persist()
        }
        return true
      } catch {
        return false
      }
    })
    remoteQueue = task
    return task
  }

  async function saveChange(change: Partial<PersistedSettings>): Promise<boolean> {
    const signal = controller.signal
    changeVersion++
    const saved = await persist({ ...change, pendingRemote: canUseRemote() })
    if (!signal.aborted && pendingRemote) void pushRemote()
    return saved
  }

  /**
   * Applies account preferences locally. Only known keys are read, each with a strict
   * type check; unknown keys and malformed values are dropped. Values are assigned straight to the
   * refs, never through the setters, which is what prevents a remote -> local -> remote loop.
   */
  async function syncFromRemote(preferences: Preferences | null | undefined): Promise<void> {
    if (!preferences || typeof preferences !== 'object') return
    let changed = false

    const remoteLanguage = preferences.language
    if (remoteLanguage === 'zh' || remoteLanguage === 'en') {
      if (language.value !== remoteLanguage) {
        language.value = remoteLanguage
        changed = true
      }
    }

    const remoteWallpaper = preferences.backgroundImage
    if (typeof remoteWallpaper === 'string' && isRemoteSafeWallpaper(remoteWallpaper)) {
      const resolved = builtinWallpaperUrl(remoteWallpaper) ?? remoteWallpaper
      if (backgroundImage.value !== resolved) {
        backgroundImage.value = resolved
        changed = true
      }
    } else if (remoteWallpaper === null && isCloudWallpaper(backgroundImage.value)) {
      backgroundImage.value = DEFAULT_WALLPAPER
      changed = true
    }

    const remoteIdle = preferences.lockIdleTimeout
    if (typeof remoteIdle === 'number' && Number.isFinite(remoteIdle) && remoteIdle >= 0) {
      if (lockIdleTimeout.value !== remoteIdle) {
        lockIdleTimeout.value = remoteIdle
        changed = true
      }
    }

    const remoteMode = preferences.linkOpenMode
    if (remoteMode === 'new-tab' || remoteMode === 'same-tab') {
      if (linkOpenMode.value !== remoteMode) {
        linkOpenMode.value = remoteMode
        changed = true
      }
    }

    if (isSearchMode(preferences.searchMode) && searchMode.value !== preferences.searchMode) {
      searchMode.value = preferences.searchMode
      changed = true
    }

    if (changed) await persist()
  }

  /** Convenience pull used after login: fetch once, apply locally, never throw. */
  async function pullRemote(): Promise<boolean> {
    const signal = controller.signal
    await localQueue
    if (signal.aborted) return false
    const getter = remoteGetter
    if (!getter || !canUseRemoteGetter()) return false
    if (pendingRemote) return pushRemote()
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

  /** A cloud mutation already changed account preferences in the same server transaction. */
  async function adoptCloudWallpaper(next: string): Promise<boolean> {
    changeVersion++
    return persist({ backgroundImage: next })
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
    adoptCloudWallpaper,
    setLockIdleTimeout,
    setLinkOpenMode,
    setSearchMode,
    t,
  }
})
