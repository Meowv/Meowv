import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import { detectLocale, translate, type Locale } from '../i18n/messages'
import { DEFAULT_WALLPAPER } from '../data/defaultLayout'

/**
 * Feature-local view of user-visible preferences. Bookmark data and the settings window itself are
 * owned by `@/features/settings`; this store only holds the four values the desktop surface reads
 * (language, wallpaper, idle lock, link mode) and the `t` translator used by every desktop component.
 * The remote hooks are injected by the shell, so this feature never calls the account API itself.
 */
export type Preferences = Record<string, unknown>

/**
 * User-visible settings that must survive a reload.
 *
 * Persistence goes through `ScopedStorage`, so a language or wallpaper chosen while signed out does
 * not leak into another account's namespace.
 *
 * `linkOpenMode` and `lockIdleTimeout` are mirrored from the original's `configStore`; the wallpaper
 * is stored as a URL or data URI here (the original kept a separate `backgroundImage` string too).
 */

const LOGICAL_KEY = 'settings'

/** Remote hooks injected by the shell once the account session is available. */
export type PreferencesGetter = () => Promise<Preferences | null>
export type PreferencesSetter = (preferences: Preferences) => Promise<boolean>

/**
 * A wallpaper is only worth syncing when it is a normal http(s) URL and small enough to travel in
 * a JSON preference document. Local photos become `data:` URIs or `blob:` URLs (often several MB)
 * and must stay in local storage instead of being copied into the account payload.
 */
const MAX_REMOTE_WALLPAPER_LENGTH = 64 * 1024

function isRemoteSafeWallpaper(value: string): boolean {
  if (value.length > MAX_REMOTE_WALLPAPER_LENGTH) return false
  if (/^data:/i.test(value)) return false
  return /^https?:\/\//i.test(value)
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
}

export const useSettingsStore = defineStore('settings', () => {
  const language = ref<Locale>(detectLocale(typeof navigator === 'undefined' ? undefined : navigator.language))
  const backgroundImage = ref<string>(DEFAULT_WALLPAPER)
  const lockIdleTimeout = ref<number>(300)
  const linkOpenMode = ref<LinkOpenMode>('new-tab')
  const hydrated = ref(false)
  let storage: ScopedStorage | null = null

  // Remote preferences are optional: without a session the store keeps working purely locally.
  let remoteGetter: PreferencesGetter | null = null
  let remoteSetter: PreferencesSetter | null = null
  let isRemoteAllowed: (() => boolean) | null = null
  // Writes are serialized so two rapid edits cannot land at the server out of order.
  let remoteQueue: Promise<boolean> = Promise.resolve(true)

  function bind(target: ScopedStorage): void {
    storage = target
  }

  /**
   * Injects the account preference endpoints. The optional `authenticated` guard lets the shell
   * skip the network entirely while signed out (the anonymous API would answer 401).
   */
  function bindRemote(getter: PreferencesGetter, setter: PreferencesSetter, authenticated?: () => boolean): void {
    remoteGetter = getter
    remoteSetter = setter
    isRemoteAllowed = authenticated ?? null
  }

  function canUseRemote(): boolean {
    return remoteSetter !== null && (isRemoteAllowed === null || isRemoteAllowed())
  }

  function canUseRemoteGetter(): boolean {
    return remoteGetter !== null && canUseRemote()
  }

  /** Builds the account payload. Unsafe wallpapers are written as null so stale ones are cleared. */
  function remotePayload(): Preferences {
    const wallpaper = backgroundImage.value
    return {
      language: language.value,
      lockIdleTimeout: lockIdleTimeout.value,
      linkOpenMode: linkOpenMode.value,
      backgroundImage: isRemoteSafeWallpaper(wallpaper) ? wallpaper : null,
    }
  }

  async function hydrate(): Promise<void> {
    if (!storage) {
      hydrated.value = true
      return
    }

    const persisted = await storage.getJson<PersistedSettings>(LOGICAL_KEY, (raw, error) => {
      console.warn('[settings] discarding corrupt record', { length: raw.length, error })
    })

    if (persisted?.language === 'zh' || persisted?.language === 'en') language.value = persisted.language
    if (typeof persisted?.backgroundImage === 'string' && persisted.backgroundImage !== '') {
      backgroundImage.value = persisted.backgroundImage
    }
    if (typeof persisted?.lockIdleTimeout === 'number' && persisted.lockIdleTimeout >= 0) {
      lockIdleTimeout.value = persisted.lockIdleTimeout
    }
    if (persisted?.linkOpenMode === 'new-tab' || persisted?.linkOpenMode === 'same-tab') {
      linkOpenMode.value = persisted.linkOpenMode
    }

    hydrated.value = true
  }

  async function persist(): Promise<void> {
    if (!storage) return
    const payload: PersistedSettings = {
      language: language.value,
      backgroundImage: backgroundImage.value,
      lockIdleTimeout: lockIdleTimeout.value,
      linkOpenMode: linkOpenMode.value,
    }
    await storage.setJson(LOGICAL_KEY, payload)
  }

  /**
   * Pushes the current settings to the account, if one is bound. Failures are reported as `false`
   * (never thrown), so a flaky network cannot turn into an unhandled rejection in a setter.
   */
  function pushRemote(): Promise<boolean> {
    if (!canUseRemote()) return Promise.resolve(false)

    const task = remoteQueue.then(async () => {
      const setter = remoteSetter
      if (!setter || !canUseRemote()) return false
      try {
        // Build the payload when the task actually runs, not when it was queued: concurrent edits
        // then all send the newest state instead of an older snapshot overwriting a newer one.
        return await setter(remotePayload())
      } catch {
        return false
      }
    })
    remoteQueue = task.catch(() => false)
    return task
  }

  /** Fire-and-forget hook used by the setters; `pushRemote` already swallows every error. */
  function scheduleRemotePush(): void {
    void pushRemote().catch(() => {})
  }

  /**
   * Applies account preferences locally. Only the four known keys are read, each with a strict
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
      if (backgroundImage.value !== remoteWallpaper) {
        backgroundImage.value = remoteWallpaper
        changed = true
      }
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

    if (changed) await persist()
  }

  /** Convenience pull used after login: fetch once, apply locally, never throw. */
  async function pullRemote(): Promise<boolean> {
    const getter = remoteGetter
    if (!getter || !canUseRemoteGetter()) return false
    try {
      const preferences = await getter()
      if (!preferences) return false
      await syncFromRemote(preferences)
      return true
    } catch {
      return false
    }
  }

  async function setLanguage(next: Locale): Promise<void> {
    if (language.value === next) return
    language.value = next
    await persist()
    scheduleRemotePush()
  }

  async function setBackgroundImage(next: string): Promise<void> {
    backgroundImage.value = next
    await persist()
    scheduleRemotePush()
  }

  async function setLockIdleTimeout(seconds: number): Promise<void> {
    lockIdleTimeout.value = Math.max(0, seconds)
    await persist()
    scheduleRemotePush()
  }

  async function setLinkOpenMode(mode: LinkOpenMode): Promise<void> {
    linkOpenMode.value = mode
    await persist()
    scheduleRemotePush()
  }

  function t(key: string, params?: Record<string, string | number>): string {
    return translate(language.value, key, params)
  }

  return {
    language,
    backgroundImage,
    lockIdleTimeout,
    linkOpenMode,
    hydrated,
    bind,
    hydrate,
    persist,
    bindRemote,
    syncFromRemote,
    pushRemote,
    pullRemote,
    setLanguage,
    setBackgroundImage,
    setLockIdleTimeout,
    setLinkOpenMode,
    t,
  }
})
