import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError } from '@/core/api'
import type { Preferences, PreferencesEnvelope } from '@/core/api/types'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from '@/i18n'
import { DEFAULT_WALLPAPER, builtinWallpaperUrl, builtinWallpaperReference } from '@/features/wallpaper'
import { isCloudWallpaper } from '@/features/wallpaper'

/**
 * 用户可见偏好的功能内视图。书签数据与设置窗口本身由 `@/features/settings` 负责；
 * 本 store 保存桌面使用的各项值（语言、壁纸、空闲锁定、打开方式），
 * 以及所有桌面组件使用的 `t` 翻译函数。
 * 远端钩子由应用注入，因此本功能不直接调用账号 API。
 */

/**
 * 需要在刷新后保留的用户可见设置。
 *
 * 持久化通过 `ScopedStorage` 完成，未登录时选择的语言或壁纸不会泄漏到其他账号命名空间。
 *
 * `linkOpenMode` 与 `lockIdleTimeout` 遵循参考偏好。壁纸状态解析内置标识，
 * 并保证 URL、按作用域隔离的本地资源引用可读。
 */

const LOGICAL_KEY = 'settings'

/** 账号会话可用后由应用注入的远端钩子。 */
type PreferencesGetter = (signal: AbortSignal) => Promise<PreferencesEnvelope>
type PreferencesSetter = (preferences: Preferences, revision: number, signal: AbortSignal) => Promise<PreferencesEnvelope>

/**
 * 偏好文档中只保存内置标识、云端引用和较短的 HTTP(S) URL。
 * 本地照片及其作用域内引用留在浏览器存储中。
 */
const MAX_REMOTE_WALLPAPER_LENGTH = 4096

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
}

interface StagePreferences {
  stageManager?: boolean
  stageAutoHide?: boolean
}

const preferenceKeys = ['language', 'backgroundImage', 'lockIdleTimeout', 'linkOpenMode'] as const
type PreferenceKey = (typeof preferenceKeys)[number]
interface PersistedSettings extends PreferenceValues, StagePreferences {
  revision?: number | null
  remoteBackground?: string | null
  pendingPreferenceKeys?: PreferenceKey[]
}

export const usePreferencesStore = defineStore('settings', () => {
  const language = ref<Locale>(DEFAULT_LOCALE)
  const backgroundImage = ref<string>(DEFAULT_WALLPAPER)
  /** 壁纸选择器产生的运行时草稿；从不持久化。 */
  const wallpaperPreview = ref<string | null>(null)
  const displayBackgroundImage = computed(() => wallpaperPreview.value ?? backgroundImage.value)
  const lockIdleTimeout = ref<number>(0)
  const linkOpenMode = ref<LinkOpenMode>('new-tab')
  const stageManager = ref(false)
  const stageAutoHide = ref(false)
  const hydrated = ref(false)
  let storage: ScopedStorage | null = null
  let controller = new AbortController()
  let revision: number | null = null
  let remoteBackground: string | null = null
  const preferenceConflict = ref<PreferencesEnvelope | null>(null)
  const preferenceError = ref(false)
  const resolvingPreferences = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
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
    clearTimeout(timer)
    preferenceConflict.value = null
    preferenceError.value = false
    resolvingPreferences.value = false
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
      backgroundImage: backgroundImage.value,
    }
  }

  /** 不安全的壁纸写为 null，以清除旧值。 */
  function remotePayload(): Preferences {
    const wallpaper = builtinWallpaperReference(backgroundImage.value)
    const payload = {
      ...values(),
      backgroundImage: isRemoteSafeWallpaper(wallpaper) ? wallpaper : remoteBackground,
    }
    return payload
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
    stageManager.value = persisted?.stageManager === true
    stageAutoHide.value = persisted?.stageAutoHide === true
    const storedPendingKeys = persisted?.pendingPreferenceKeys
    pendingKeys = Array.isArray(storedPendingKeys)
      ? preferenceKeys.filter(key => storedPendingKeys.includes(key))
      : []
    revision = persisted?.revision ?? null
    remoteBackground = persisted?.remoteBackground ?? null
    hydrated.value = true
  }

  function persist(
    change: PreferenceValues & StagePreferences = {},
    updatePending: (keys: PreferenceKey[]) => PreferenceKey[] = (keys) => keys,
    remote?: PreferencesEnvelope,
  ): Promise<boolean> {
    const target = storage
    const signal = controller.signal
    const task = localQueue.then(async () => {
      if (signal.aborted) return false
      const payload: PersistedSettings = {
        ...values(),
        stageManager: stageManager.value,
        stageAutoHide: stageAutoHide.value,
        ...change,
        pendingPreferenceKeys: updatePending(pendingKeys),
        revision: remote ? remote.revision : revision,
        remoteBackground: remote
          ? typeof remote.preferences.backgroundImage === 'string' ? remote.preferences.backgroundImage : null
          : remoteBackground,
      }
      payload.backgroundImage = builtinWallpaperReference(payload.backgroundImage ?? DEFAULT_WALLPAPER)
      await target?.setJson(LOGICAL_KEY, payload)
      if (!signal.aborted) restoreStorage(target, payload)
      return true
    })
    localQueue = task.then(() => {}, () => {})
    return task
  }

  function showRemoteError(cause: unknown): void {
    const current = cause instanceof ApiError && cause.status === 409 && cause.code === 'revision_conflict'
      ? (cause.body as { current?: PreferencesEnvelope } | undefined)?.current : undefined
    if (current) preferenceConflict.value = current
    else preferenceError.value = true
  }

  async function writePreferences(expected: number, signal: AbortSignal): Promise<boolean> {
    const snapshot = remotePayload()
    const saved = await remoteSetter!(snapshot, expected, signal)
    if (signal.aborted) return false
    await persist({}, keys => {
      const latest = remotePayload()
      return keys.filter(key => snapshot[key] !== latest[key])
    }, saved)
    if (signal.aborted) return false
    preferenceConflict.value = null
    preferenceError.value = false
    return true
  }

  function queueRemote(operation: (signal: AbortSignal) => Promise<boolean>): Promise<boolean> {
    const signal = controller.signal
    const task = remoteQueue.then(async () => {
      await localQueue
      if (signal.aborted || !canUseRemoteGetter()) return false
      try {
        return await operation(signal)
      } catch (cause) {
        if (!signal.aborted) showRemoteError(cause)
        return false
      }
    })
    remoteQueue = task
    return task
  }

  async function saveChange(change: PreferenceValues): Promise<boolean> {
    const signal = controller.signal
    const changes = canUseRemote() ? preferenceKeys.filter(key => key in change &&
      (key !== 'backgroundImage' || isRemoteSafeWallpaper(builtinWallpaperReference(change.backgroundImage!)))) : []
    const saved = await persist(change, keys => {
      const edited = 'backgroundImage' in change && !changes.includes('backgroundImage')
        ? keys.filter(key => key !== 'backgroundImage') : keys
      return [...new Set([...edited, ...changes])]
    })
    if (!signal.aborted && pendingKeys.length > 0) {
      clearTimeout(timer)
      timer = setTimeout(() => void pullRemote(), 250)
    }
    return saved
  }

  /**
   * 在本地应用账号偏好。只读取已知键并逐一做严格类型检查；
   * 未知键和格式错误的值会被丢弃。值直接赋给 ref，不经过 setter，
   * 从而避免“远端 → 本地 → 远端”的循环。
   */
  async function syncFromRemote(remote: PreferencesEnvelope): Promise<void> {
    const { preferences } = remote
    const change: PreferenceValues = {
      language: isLocale(preferences.language) ? preferences.language : DEFAULT_LOCALE,
      lockIdleTimeout: typeof preferences.lockIdleTimeout === 'number' &&
        Number.isInteger(preferences.lockIdleTimeout) && preferences.lockIdleTimeout >= 0
        ? preferences.lockIdleTimeout : 0,
      linkOpenMode: preferences.linkOpenMode === 'same-tab' ? 'same-tab' : 'new-tab',
    }
    const remoteWallpaper = preferences.backgroundImage
    const localOnlyWallpaper = !isRemoteSafeWallpaper(builtinWallpaperReference(backgroundImage.value))
    if (!localOnlyWallpaper) {
      change.backgroundImage = typeof remoteWallpaper === 'string' && isRemoteSafeWallpaper(remoteWallpaper)
        ? builtinWallpaperUrl(remoteWallpaper) ?? remoteWallpaper : DEFAULT_WALLPAPER
    }

    await persist(change, () => [], remote)
  }

  function pullRemote(): Promise<boolean> {
    return queueRemote(async signal => {
      if (preferenceConflict.value) return false
      const remote = await remoteGetter!(signal)
      if (signal.aborted) return false
      await localQueue
      if (signal.aborted) return false
      if (pendingKeys.length === 0) {
        await syncFromRemote(remote)
        preferenceError.value = false
        return true
      }
      if (remote.revision !== (revision ?? 0)) {
        const current = remotePayload()
        if (pendingKeys.every(key => current[key] === remote.preferences[key])) {
          await syncFromRemote(remote)
          preferenceError.value = false
          return true
        }
        preferenceConflict.value = remote
        return false
      }
      return writePreferences(remote.revision, signal)
    })
  }

  async function resolvePreferences(useLocal: boolean): Promise<boolean> {
    if (!preferenceConflict.value || resolvingPreferences.value) return false
    const signal = controller.signal
    resolvingPreferences.value = true
    try {
      return await queueRemote(async currentSignal => {
        const remote = preferenceConflict.value
        if (!remote) return false
        if (useLocal) return writePreferences(remote.revision, currentSignal)
        await syncFromRemote(remote)
        preferenceConflict.value = null
        preferenceError.value = false
        return true
      })
    } finally {
      if (!signal.aborted) resolvingPreferences.value = false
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
    const signal = controller.signal
    const current = await remoteGetter!(signal)
    if (signal.aborted) return false
    return persist({ backgroundImage: next }, keys => keys.filter(key => key !== 'backgroundImage'), current)
  }

  /** 云壁纸更新偏好版本前，先处理本机待提交设置。 */
  async function queueCloudWallpaperMutation<T>(operation: () => Promise<T>): Promise<T> {
    const signal = controller.signal
    if (!await pullRemote() || signal.aborted || preferenceConflict.value)
      throw new Error(t('sync.preferenceConflict'))
    const task = remoteQueue.then(async () => {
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

  function setStageManager(enabled: boolean): Promise<boolean> {
    return persist({ stageManager: enabled })
  }

  function setStageAutoHide(enabled: boolean): Promise<boolean> {
    return persist({ stageAutoHide: enabled })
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
    stageManager,
    stageAutoHide,
    hydrated,
    preferenceConflict,
    preferenceError,
    resolvingPreferences,
    resolvePreferences,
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
    setStageManager,
    setStageAutoHide,
    t,
  }
})
