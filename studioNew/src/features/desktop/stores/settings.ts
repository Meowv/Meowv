import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from '../i18n/messages'
import { DEFAULT_WALLPAPER, builtinWallpaperUrl, builtinWallpaperReference } from '../data/defaultLayout'
import { isSearchMode, type SearchMode } from '../utils/search'
import { isCloudWallpaper } from '@/features/providers/wallpaperStorage'

/**
 * 用户可见偏好的功能内视图。书签数据与设置窗口本身由 `@/features/settings` 负责；
 * 本 store 保存桌面使用的各项值（语言、壁纸、空闲锁定、打开方式），
 * 以及所有桌面组件使用的 `t` 翻译函数。
 * 远端钩子由应用注入，因此本功能不直接调用账号 API。
 */
type Preferences = Record<string, unknown>

/**
 * 需要在刷新后保留的用户可见设置。
 *
 * 持久化通过 `ScopedStorage` 完成，未登录时选择的语言或壁纸不会泄漏到其他账号命名空间。
 *
 * `linkOpenMode` 与 `lockIdleTimeout` 遵循参考偏好。壁纸状态解析内置标识，
 * 并保证 URL、旧版 data URI 与按作用域隔离的本地资源引用可读。
 */

const LOGICAL_KEY = 'settings'

/** 账号会话可用后由应用注入的远端钩子。 */
type PreferencesGetter = (signal: AbortSignal) => Promise<Preferences>
type PreferencesSetter = (preferences: Preferences, signal: AbortSignal) => Promise<void>

/**
 * 偏好文档中只保存内置标识、云端引用和较短的 HTTP(S) URL。
 * 本地照片及其作用域内引用留在浏览器存储中。
 */
const MAX_REMOTE_WALLPAPER_LENGTH = 64 * 1024

function isRemoteSafeWallpaper(value: string): boolean {
  if (value.length > MAX_REMOTE_WALLPAPER_LENGTH) return false
  if (/^data:/i.test(value)) return false
  return builtinWallpaperUrl(value) !== undefined || isCloudWallpaper(value) || /^https?:\/\//i.test(value)
}

/** 设置窗口提供的选项；原实现同样提供这五个值加“永不”。 */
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
  pendingRemote?: boolean // 按字段记录出现之前写入的记录。
  pendingPreferenceKeys?: PreferenceKey[]
}

export const useSettingsStore = defineStore('settings', () => {
  const language = ref<Locale>(DEFAULT_LOCALE)
  const backgroundImage = ref<string>(DEFAULT_WALLPAPER)
  /** 壁纸选择器产生的运行时草稿；从不持久化。 */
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

  // 远端偏好是可选的：没有会话时 store 完全在本地工作。
  let remoteGetter: PreferencesGetter | null = null
  let remoteSetter: PreferencesSetter | null = null
  let isRemoteAllowed: (() => boolean) | null = null
  // 写入串行化，避免两次快速编辑在服务端乱序落地。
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

  /** 不安全的壁纸写为 null，以清除旧值。 */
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
    language.value = isLocale(persisted?.language) ? persisted.language : DEFAULT_LOCALE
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
   * 若有绑定账号，把当前设置推送到账号。失败返回 `false` 而不抛异常，
   * 避免网络波动在 setter 中变成未处理的 Promise 拒绝。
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
   * 在本地应用账号偏好。只读取已知键并逐一做严格类型检查；
   * 未知键和格式错误的值会被丢弃。值直接赋给 ref，不经过 setter，
   * 从而避免“远端 → 本地 → 远端”的循环。
   */
  async function syncFromRemote(preferences: Preferences | null | undefined): Promise<void> {
    if (!preferences || typeof preferences !== 'object') return
    const change: PreferenceValues = {}

    const remoteLanguage = preferences.language
    if (isLocale(remoteLanguage) && language.value !== remoteLanguage) {
      change.language = remoteLanguage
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

  /** 登录后使用的便捷拉取：取一次、本地应用、不抛异常。 */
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

  /** 预览壁纸候选但不写入；关闭选择器会恢复已保存的图片。 */
  function previewWallpaper(next: string | null): void {
    wallpaperPreview.value = next && next !== backgroundImage.value ? next : null
  }

  function clearWallpaperPreview(): void {
    wallpaperPreview.value = null
  }

  /** 云端变更已在同一服务端事务中更新账号偏好。 */
  async function adoptCloudWallpaper(next: string): Promise<boolean> {
    changeVersion++
    return persist({ backgroundImage: next }, keys => keys.filter(key => key !== 'backgroundImage'))
  }

  /** 显式上传或删除改变云端选择前，等待此前的偏好写入完成。 */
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
