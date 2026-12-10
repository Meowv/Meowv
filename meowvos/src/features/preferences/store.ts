import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError } from '@/core/api'
import type { Preferences, PreferencesEnvelope } from '@/core/api/types'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import { DOCK_DEFAULTS, DOCK_MAGNIFICATION, DOCK_SIZE, MINIMIZE_EFFECTS, TITLE_DOUBLE_CLICK_ACTIONS, type DockPreferences, type MinimizeEffect, type TitleDoubleClick } from '@/domain/dock'
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from '@/i18n'
import { DEFAULT_ACCENT_COLOR } from '@/shared/theme'
import { supportedTimeZone } from '@/shared/time/timeZones'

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
 * `linkOpenMode` 与 `lockIdleTimeout` 遵循参考偏好。壁纸字段只保存较短的
 * HTTP(S) URL，本地资源引用不会离开当前作用域。
 */

const LOGICAL_KEY = 'settings'

/** 账号会话可用后由应用注入的远端钩子。 */
type PreferencesGetter = (signal: AbortSignal) => Promise<PreferencesEnvelope>
type PreferencesSetter = (preferences: Preferences, revision: number, signal: AbortSignal) => Promise<PreferencesEnvelope>

/**
 * 偏好文档中只保存较短的 HTTP(S) URL。
 * 本地照片及其作用域内引用留在浏览器存储中。
 */
const MAX_REMOTE_WALLPAPER_LENGTH = 4096

function isRemoteSafeWallpaper(value: string): boolean {
  if (value.length > MAX_REMOTE_WALLPAPER_LENGTH) return false
  if (/^data:/i.test(value)) return false
  return /^https?:\/\//i.test(value)
}

/** 设置窗口提供的选项；原实现同样提供这五个值加“永不”。 */
export const LOCK_IDLE_OPTIONS = [60, 300, 900, 1800, 0] as const
export type LinkOpenMode = 'new-tab' | 'same-tab'

export const APPEARANCE_MODES = ['system', 'light', 'dark'] as const
export type AppearanceMode = (typeof APPEARANCE_MODES)[number]

function isAppearanceMode(value: unknown): value is AppearanceMode {
  return APPEARANCE_MODES.some(mode => mode === value)
}

export const THEME_COLORS = {
  blue: '#007aff', purple: '#903b96', pink: '#f54498', red: '#e43236',
  orange: '#fb8517', yellow: '#ffc624', green: DEFAULT_ACCENT_COLOR, gray: '#999999',
} as const
export type ThemeColor = keyof typeof THEME_COLORS

function isThemeColor(value: unknown): value is ThemeColor {
  return typeof value === 'string' && Object.hasOwn(THEME_COLORS, value)
}

interface PreferenceValues extends Partial<DockPreferences> {
  themeColor?: ThemeColor
  appearance?: AppearanceMode
  language?: Locale
  backgroundImage?: string
  lockIdleTimeout?: number
  holdSpaceToLock?: boolean
  lockScreenAvatar?: boolean
  timeZone?: string
  linkOpenMode?: LinkOpenMode
  stageManager?: boolean
  stageAutoHide?: boolean
}

const preferenceKeys = ['language', 'backgroundImage', 'lockIdleTimeout', 'holdSpaceToLock', 'linkOpenMode', 'stageManager', 'stageAutoHide',
  'dockSize', 'dockMagnification', 'dockMinimizeEffect', 'titleDoubleClick', 'dockAutoHide', 'dockBounce', 'dockIndicators',
  'themeColor', 'appearance', 'lockScreenAvatar'] as const
type PreferenceKey = (typeof preferenceKeys)[number]
interface PersistedSettings extends PreferenceValues {
  revision?: number | null
  pendingPreferenceKeys?: PreferenceKey[]
  /** 最后一次与服务端一致的值，用于判断哪些字段是本地改动、哪些是远端改动。 */
  syncedPreferences?: Preferences
}

function readDock(source: Partial<Record<keyof DockPreferences, unknown>>): DockPreferences {
  return {
    dockSize: typeof source.dockSize === 'number' && Number.isInteger(source.dockSize) &&
      source.dockSize >= DOCK_SIZE.min ? Math.min(source.dockSize, DOCK_SIZE.max) : DOCK_DEFAULTS.dockSize,
    dockMagnification: typeof source.dockMagnification === 'number' &&
      source.dockMagnification >= DOCK_MAGNIFICATION.min && source.dockMagnification <= DOCK_MAGNIFICATION.max ? source.dockMagnification : DOCK_DEFAULTS.dockMagnification,
    dockMinimizeEffect: MINIMIZE_EFFECTS.includes(source.dockMinimizeEffect as MinimizeEffect)
      ? source.dockMinimizeEffect as MinimizeEffect : DOCK_DEFAULTS.dockMinimizeEffect,
    titleDoubleClick: TITLE_DOUBLE_CLICK_ACTIONS.includes(source.titleDoubleClick as TitleDoubleClick)
      ? source.titleDoubleClick as TitleDoubleClick : DOCK_DEFAULTS.titleDoubleClick,
    dockAutoHide: source.dockAutoHide === true,
    dockBounce: source.dockBounce !== false,
    dockIndicators: source.dockIndicators !== false,
  }
}

export const usePreferencesStore = defineStore('settings', () => {
  const language = ref<Locale>(DEFAULT_LOCALE)
  const backgroundImage = ref<string>('')
  /** 壁纸选择器产生的运行时草稿；从不持久化。 */
  const wallpaperPreview = ref<string | null>(null)
  const displayBackgroundImage = computed(() => wallpaperPreview.value ?? backgroundImage.value)
  const lockIdleTimeout = ref<number>(0)
  const holdSpaceToLock = ref(false)
  /**
   * 锁屏是否显示当前账号的头像。只对已登录用户有意义，随账号偏好一起同步。
   */
  const lockScreenAvatar = ref(false)
  /**
   * 生效时区（IANA 名）。空字符串表示跟随系统，默认即如此——
   * 这样默认值永远是「当前时区」，用户换时区后也不会被旧值钉住。
   * 时区只存本地：空值表示跟随系统，跨设备同步会覆盖本机的跟随设置。
   */
  const timeZone = ref('')
  const linkOpenMode = ref<LinkOpenMode>('new-tab')
  const stageManager = ref(false)
  const stageAutoHide = ref(false)
  const savedDock = ref({ ...DOCK_DEFAULTS })
  const themeColor = ref<ThemeColor>('green')
  const appearance = ref<AppearanceMode>('system')
  const draftDock = ref<Partial<DockPreferences>>({})
  const dock = computed(() => ({ ...savedDock.value, ...draftDock.value }))
  const pendingKeys = ref<PreferenceKey[]>([])
  const preferencePending = computed(() => pendingKeys.value.length > 0)
  const preferenceSyncCount = ref(0)
  const preferenceSyncing = computed(() => preferenceSyncCount.value > 0)
  const hydrated = ref(false)
  let storage: ScopedStorage | null = null
  let controller = new AbortController()
  let revision: number | null = null
  /** 三方合并的基准快照；为 null 时退回整份冲突处理。 */
  let syncedPreferences: Preferences | null = null
  const preferenceConflict = ref<PreferencesEnvelope | null>(null)
  const preferenceError = ref(false)
  const resolvingPreferences = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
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
    preferenceSyncCount.value = 0
    draftDock.value = {}
  }

  function canUseRemote(): boolean {
    return remoteSetter !== null && (isRemoteAllowed === null || isRemoteAllowed())
  }

  function canUseRemoteGetter(): boolean {
    return remoteGetter !== null && canUseRemote()
  }

  function syncableValues(): Required<Pick<PreferenceValues, PreferenceKey>> {
    return {
      language: language.value,
      lockIdleTimeout: lockIdleTimeout.value,
      holdSpaceToLock: holdSpaceToLock.value,
      linkOpenMode: linkOpenMode.value,
      backgroundImage: backgroundImage.value,
      stageManager: stageManager.value,
      stageAutoHide: stageAutoHide.value,
      themeColor: themeColor.value,
      appearance: appearance.value,
      lockScreenAvatar: lockScreenAvatar.value,
      ...savedDock.value,
    }
  }

  /** 不安全的壁纸写为 null，以清除旧值。 */
  function remotePayload(): Preferences {
    return {
      ...syncableValues(),
      backgroundImage: isRemoteSafeWallpaper(backgroundImage.value) ? backgroundImage.value : null,
    }
  }

  async function readStorage(target: ScopedStorage | null): Promise<PersistedSettings | null> {
    await localQueue
    return target?.getJson<PersistedSettings>(LOGICAL_KEY) ?? Promise.resolve(null)
  }

  function restoreStorage(target: ScopedStorage | null, persisted: PersistedSettings | null): void {
    storage = target
    themeColor.value = isThemeColor(persisted?.themeColor) ? persisted.themeColor : 'green'
    appearance.value = isAppearanceMode(persisted?.appearance) ? persisted.appearance : 'system'
    language.value = isLocale(persisted?.language) ? persisted.language : DEFAULT_LOCALE
    backgroundImage.value = typeof persisted?.backgroundImage === 'string' && persisted.backgroundImage
      ? persisted.backgroundImage
      : ''
    wallpaperPreview.value = null
    lockIdleTimeout.value = typeof persisted?.lockIdleTimeout === 'number' && persisted.lockIdleTimeout >= 0
      ? persisted.lockIdleTimeout
      : 0
    holdSpaceToLock.value = persisted?.holdSpaceToLock === true
    lockScreenAvatar.value = persisted?.lockScreenAvatar === true
    timeZone.value = supportedTimeZone(persisted?.timeZone) ?? ''
    linkOpenMode.value = persisted?.linkOpenMode === 'same-tab' ? 'same-tab' : 'new-tab'
    stageManager.value = persisted?.stageManager === true
    stageAutoHide.value = persisted?.stageAutoHide === true
    savedDock.value = readDock(persisted ?? {})
    const storedPendingKeys = persisted?.pendingPreferenceKeys
    pendingKeys.value = Array.isArray(storedPendingKeys)
      ? preferenceKeys.filter(key => storedPendingKeys.includes(key))
      : []
    revision = persisted?.revision ?? null
    syncedPreferences = persisted?.syncedPreferences ?? null
    hydrated.value = true
  }

  function persist(
    change: PreferenceValues = {},
    updatePending: (keys: PreferenceKey[]) => PreferenceKey[] = (keys) => keys,
    remote?: PreferencesEnvelope,
  ): Promise<boolean> {
    const target = storage
    const signal = controller.signal
    const task = localQueue.then(async () => {
      if (signal.aborted) return false
      const payload: PersistedSettings = {
        ...syncableValues(),
        themeColor: themeColor.value,
        appearance: appearance.value,
        lockScreenAvatar: lockScreenAvatar.value,
        timeZone: timeZone.value,
        ...change,
        pendingPreferenceKeys: updatePending(pendingKeys.value),
        revision: remote ? remote.revision : revision,
        syncedPreferences: syncedPreferences ?? undefined,
      }
      await target?.setJson(LOGICAL_KEY, payload)
      if (!signal.aborted) restoreStorage(target, payload)
      return true
    })
    localQueue = task.then(() => {}, () => {})
    return task
  }

  /**
   * 三方合并：以最后一次同步快照为基准，判断每个本地改动字段是否与远端冲突。
   * 只有同一字段两端都改了且值不同才返回冲突。
   */
  function planMerge(local: Preferences, remote: Preferences): { keepLocal: PreferenceValues; conflicts: PreferenceKey[] } {
    const keepLocal: Record<string, unknown> = {}
    const conflicts: PreferenceKey[] = []
    const base = syncedPreferences
    for (const key of pendingKeys.value) {
      const localValue = local[key]
      const remoteValue = remote[key]
      if (localValue === remoteValue) continue
      // 没有基准时无法区分"远端也改了"，退回整份冲突处理。
      if (!base) {
        conflicts.push(key)
        continue
      }
      if (remoteValue === base[key]) {
        keepLocal[key] = localValue
        continue
      }
      if (localValue === base[key]) continue
      conflicts.push(key)
    }
    return { keepLocal: keepLocal as PreferenceValues, conflicts }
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
    syncedPreferences = snapshot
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
    preferenceSyncCount.value++
    const task = remoteQueue.then(async () => {
      await localQueue
      if (signal.aborted || !canUseRemoteGetter()) return false
      try {
        return await operation(signal)
      } catch (cause) {
        if (!signal.aborted) showRemoteError(cause)
        return false
      }
    }).finally(() => {
      if (!signal.aborted) preferenceSyncCount.value--
    })
    remoteQueue = task
    return task
  }

  async function saveChange(change: PreferenceValues): Promise<boolean> {
    const signal = controller.signal
    const changes = canUseRemote() ? preferenceKeys.filter(key => key in change &&
      (key !== 'backgroundImage' || isRemoteSafeWallpaper(change.backgroundImage!))) : []
    const saved = await persist(change, keys => {
      const edited = 'backgroundImage' in change && !changes.includes('backgroundImage')
        ? keys.filter(key => key !== 'backgroundImage') : keys
      return [...new Set([...edited, ...changes])]
    })
    if (!signal.aborted && pendingKeys.value.length > 0) {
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
      holdSpaceToLock: typeof preferences.holdSpaceToLock === 'boolean'
        ? preferences.holdSpaceToLock : holdSpaceToLock.value,
      linkOpenMode: preferences.linkOpenMode === 'same-tab' ? 'same-tab' : 'new-tab',
      stageManager: typeof preferences.stageManager === 'boolean' ? preferences.stageManager : stageManager.value,
      stageAutoHide: typeof preferences.stageAutoHide === 'boolean' ? preferences.stageAutoHide : stageAutoHide.value,
      themeColor: isThemeColor(preferences.themeColor) ? preferences.themeColor : themeColor.value,
      appearance: isAppearanceMode(preferences.appearance) ? preferences.appearance : appearance.value,
      lockScreenAvatar: typeof preferences.lockScreenAvatar === 'boolean'
        ? preferences.lockScreenAvatar : lockScreenAvatar.value,
      ...readDock({ ...savedDock.value, ...preferences }),
    }
    const remoteWallpaper = preferences.backgroundImage
    const localOnlyWallpaper = !isRemoteSafeWallpaper(backgroundImage.value)
    if (!localOnlyWallpaper) {
      change.backgroundImage = typeof remoteWallpaper === 'string' && isRemoteSafeWallpaper(remoteWallpaper)
        ? remoteWallpaper : ''
    }

    syncedPreferences = remote.preferences
    await persist(change, () => [], remote)
  }

  function pullRemote(): Promise<boolean> {
    return queueRemote(async signal => {
      if (preferenceConflict.value) return false
      const remote = await remoteGetter!(signal)
      if (signal.aborted) return false
      await localQueue
      if (signal.aborted) return false
      if (pendingKeys.value.length === 0) {
        await syncFromRemote(remote)
        if (signal.aborted) return false
        preferenceError.value = false
        return true
      }
      if (remote.revision !== (revision ?? 0)) {
        const current = remotePayload()
        if (pendingKeys.value.every(key => current[key] === remote.preferences[key])) {
          await syncFromRemote(remote)
          preferenceError.value = false
          return true
        }
        const merge = planMerge(current, remote.preferences)
        if (merge.conflicts.length > 0) {
          preferenceConflict.value = remote
          return false
        }
        await syncFromRemote(remote)
        if (signal.aborted) return false
        const keepLocal = Object.keys(merge.keepLocal) as PreferenceKey[]
        if (keepLocal.length === 0) {
          preferenceError.value = false
          return true
        }
        // 先采用远端，再把本地独占的字段合并回来并写回服务端。
        await persist(merge.keepLocal, keys => [...new Set([...keys, ...keepLocal])])
        if (signal.aborted) return false
        return writePreferences(remote.revision, signal)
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

  async function setHoldSpaceToLock(enabled: boolean): Promise<void> {
    await saveChange({ holdSpaceToLock: enabled })
  }

  function setLockScreenAvatar(enabled: boolean): Promise<boolean> {
    return saveChange({ lockScreenAvatar: enabled })
  }

  /** 只写本地：时区不参与远端偏好同步。空值或非法值回落到「跟随系统」。 */
  function setTimeZone(zone: string): Promise<boolean> {
    return persist({ timeZone: supportedTimeZone(zone) ?? '' })
  }

  async function setLinkOpenMode(mode: LinkOpenMode): Promise<void> {
    await saveChange({ linkOpenMode: mode })
  }

  function setStageManager(enabled: boolean): Promise<boolean> {
    return saveChange({ stageManager: enabled })
  }

  function setStageAutoHide(enabled: boolean): Promise<boolean> {
    return saveChange({ stageAutoHide: enabled })
  }

  function previewDock(draft: Partial<DockPreferences> | null): void {
    draftDock.value = draft ? { ...draftDock.value, ...draft } : {}
  }

  function clearDockPreview(key: keyof DockPreferences, value: number): void {
    if (draftDock.value[key] === value) delete draftDock.value[key]
  }

  function setDock<K extends keyof DockPreferences>(key: K, value: DockPreferences[K]): Promise<boolean> {
    return saveChange({ [key]: value })
  }

  function t(key: string, params?: Record<string, string | number>): string {
    return translate(language.value, key, params)
  }

  return {
    language,
    themeColor,
    setThemeColor: (color: ThemeColor) => saveChange({ themeColor: color }),
    appearance,
    flushLocalWrites: () => localQueue,
    setAppearance: (mode: AppearanceMode) => saveChange({ appearance: mode }),
    backgroundImage,
    displayBackgroundImage,
    wallpaperPreview,
    lockIdleTimeout,
    holdSpaceToLock,
    lockScreenAvatar,
    timeZone,
    linkOpenMode,
    stageManager,
    stageAutoHide,
    dock,
    setDock,
    previewingDockMagnification: computed(() => draftDock.value.dockMagnification !== undefined),
    previewDock,
    clearDockPreview,
    preferencePending,
    preferenceSyncing,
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
    setHoldSpaceToLock,
    setLockScreenAvatar,
    setTimeZone,
    setLinkOpenMode,
    setStageManager,
    setStageAutoHide,
    t,
  }
})
