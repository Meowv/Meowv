import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { ApiError } from '@/core/api';
import type { Preferences, PreferencesEnvelope } from '@/core/api/types';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  DOCK_DEFAULTS,
  DOCK_MAGNIFICATION,
  DOCK_PIN_LIMIT,
  DOCK_SIZE,
  MINIMIZE_EFFECTS,
  TITLE_DOUBLE_CLICK_ACTIONS,
  normalizeDockPins,
  type DockPreferences,
  type MinimizeEffect,
  type TitleDoubleClick,
} from '@/domain/dock';
import {
  DEFAULT_DESKTOP_SCROLL_DIRECTION,
  normalizeDesktopScrollDirection,
  type DesktopScrollDirection,
} from '@/domain/desktop';
import { activeLocale, DEFAULT_LOCALE, isLocale, translate, type Locale } from '@/i18n';
import { mergeWoodenFish, normalizeWoodenFish } from '@/domain/woodenFish';
import { DEFAULT_ACCENT_COLOR } from '@/shared/theme';
import { supportedTimeZone } from '@/shared/time/timeZones';
import { normalizeFont, normalizeTextSize, type UiFont, type UiTextSize } from './typography';

/**
 * 用户可见偏好的功能内视图。书签数据与设置窗口本身由 `@/features/settings` 负责；
 * 本 store 保存桌面使用的各项值（语言、外观、空闲锁定、Dock、打开方式），
 * 以及所有桌面组件使用的 `t` 翻译函数。
 * 远端钩子由应用注入，因此本功能不直接调用账号 API。
 */

/**
 * 需要在刷新后保留的用户可见设置。
 *
 * 持久化通过 `ScopedStorage` 完成，未登录时选择的语言不会泄漏到其他账号命名空间。
 *
 * `linkOpenMode` 与 `lockIdleTimeout` 遵循参考偏好。
 */

const LOGICAL_KEY = 'settings';

/** 账号会话可用后由应用注入的远端钩子。 */
type PreferencesGetter = (signal: AbortSignal) => Promise<PreferencesEnvelope>;
type PreferencesSetter = (
  preferences: Preferences,
  revision: number,
  signal: AbortSignal,
) => Promise<PreferencesEnvelope>;

/** 设置窗口提供的选项；原实现同样提供这五个值加“永不”。 */
export const LOCK_IDLE_OPTIONS = [60, 300, 900, 1800, 0] as const;
export type LinkOpenMode = 'new-tab' | 'same-tab';

export const APPEARANCE_MODES = ['system', 'light', 'dark'] as const;
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

/** 名字按 UTF-16 长度计数，与 API 偏好白名单的上限一致。 */
export const DISPLAY_NAME_MAX_LENGTH = 24;

function readDisplayName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= DISPLAY_NAME_MAX_LENGTH ? trimmed : '';
}

function isAppearanceMode(value: unknown): value is AppearanceMode {
  return APPEARANCE_MODES.some((mode) => mode === value);
}

export const THEME_COLORS = {
  blue: '#007aff',
  purple: '#903b96',
  pink: '#f54498',
  red: '#e43236',
  orange: '#fb8517',
  yellow: '#ffc624',
  green: DEFAULT_ACCENT_COLOR,
  gray: '#999999',
} as const;
export type ThemeColor = keyof typeof THEME_COLORS;

function isThemeColor(value: unknown): value is ThemeColor {
  return typeof value === 'string' && Object.hasOwn(THEME_COLORS, value);
}

interface PreferenceValues extends Partial<DockPreferences> {
  themeColor?: ThemeColor;
  appearance?: AppearanceMode;
  language?: Locale;
  lockIdleTimeout?: number;
  holdSpaceToLock?: boolean;
  lockScreenAvatar?: boolean;
  displayName?: string;
  lockScreenName?: boolean;
  timeZone?: string;
  linkOpenMode?: LinkOpenMode;
  stageManager?: boolean;
  stageAutoHide?: boolean;
  /**
   * 桌面分页轴。本地偏好，刻意不进入 `preferenceKeys`：
   * 同一账号在宽屏与竖屏可以使用不同方向，而桌面布局仍保持同步。
   */
  desktopScrollDirection?: DesktopScrollDirection;
  uiTextSize?: UiTextSize;
  uiFont?: UiFont;
  dockPins?: unknown;
  appOrder?: unknown;
  currentPage?: unknown;
  widgetCenter?: unknown;
  controlCenter?: unknown;
  wallpaper?: unknown;
  woodenFish?: unknown;
}

const structuredKeys = [
  'dockPins',
  'appOrder',
  'currentPage',
  'widgetCenter',
  'controlCenter',
  'wallpaper',
  'woodenFish',
] as const;
type StructuredKey = (typeof structuredKeys)[number];

const preferenceKeys = [
  'language',
  'timeZone',
  'lockIdleTimeout',
  'holdSpaceToLock',
  'linkOpenMode',
  'stageManager',
  'stageAutoHide',
  'dockSize',
  'dockMagnification',
  'dockMinimizeEffect',
  'titleDoubleClick',
  'dockAutoHide',
  'dockBounce',
  'dockIndicators',
  'themeColor',
  'appearance',
  'lockScreenAvatar',
  'displayName',
  'lockScreenName',
  ...structuredKeys,
] as const;

function equal(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function stringArray(value: unknown, maxCount: number, maxLength: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maxCount &&
    value.every((item) => typeof item === 'string' && item.length <= maxLength)
  );
}

function objectArray(
  value: unknown,
  property: string,
  maxCount: number,
): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Array.isArray((value as Record<string, unknown>)[property]) &&
    ((value as Record<string, unknown>)[property] as unknown[]).length <= maxCount
  );
}

function validStructured(key: StructuredKey, value: unknown): boolean {
  switch (key) {
    case 'dockPins':
      return (
        !!value &&
        typeof value === 'object' &&
        stringArray((value as { pins?: unknown }).pins, DOCK_PIN_LIMIT, 128)
      );
    case 'appOrder':
      return stringArray(value, 64, 128);
    case 'currentPage':
      return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
    case 'widgetCenter':
      return objectArray(value, 'items', 5000);
    case 'controlCenter':
      return objectArray(value, 'items', 64) && objectArray(value, 'menuBar', 64);
    case 'wallpaper':
      return (
        !!value &&
        typeof value === 'object' &&
        !!(value as { config?: unknown }).config &&
        typeof (value as { config?: unknown }).config === 'object' &&
        objectArray(value, 'favorites', 500)
      );
    case 'woodenFish':
      return normalizeWoodenFish(value) !== undefined;
  }
}

// 旧版本可能保存过多项目；修复长度，不放宽元素的类型和长度约束。
function restoreDockPins(pins: unknown): string[] | undefined {
  if (!stringArray(pins, Infinity, 128)) return undefined;
  return pins.length >= DOCK_PIN_LIMIT ? normalizeDockPins(pins) : pins;
}

// 本地程序坞保存带 pins 的对象，v1 线上契约使用字符串数组。
function fromRemote(remote: PreferencesEnvelope): PreferencesEnvelope {
  const { dockPins, ...rest } = remote.preferences;
  delete rest.uiFont;
  delete rest.uiTextSize;
  const pins = restoreDockPins(dockPins);
  if (pins) rest.dockPins = { pins };
  return { ...remote, preferences: rest };
}

function pickStructured(source: object): Preferences {
  const result: Preferences = {};
  const values = source as Record<string, unknown>;
  for (const key of structuredKeys) {
    if (key === 'dockPins') {
      const pins = restoreDockPins((values.dockPins as { pins?: unknown } | undefined)?.pins);
      if (pins) result.dockPins = { pins };
    } else if (key === 'woodenFish') {
      const fish = normalizeWoodenFish(values.woodenFish);
      if (fish) result.woodenFish = fish;
    } else if (key in values && validStructured(key, values[key])) result[key] = values[key];
  }
  return result;
}
type PreferenceKey = (typeof preferenceKeys)[number];
interface PersistedSettings extends PreferenceValues {
  revision?: number | null;
  pendingPreferenceKeys?: PreferenceKey[];
  /** 最后一次与服务端一致的值，用于判断哪些字段是本地改动、哪些是远端改动。 */
  syncedPreferences?: Preferences;
}

function readDock(source: Partial<Record<keyof DockPreferences, unknown>>): DockPreferences {
  return {
    dockSize:
      typeof source.dockSize === 'number' &&
      Number.isInteger(source.dockSize) &&
      source.dockSize >= DOCK_SIZE.min
        ? Math.min(source.dockSize, DOCK_SIZE.max)
        : DOCK_DEFAULTS.dockSize,
    dockMagnification:
      typeof source.dockMagnification === 'number' &&
      source.dockMagnification >= DOCK_MAGNIFICATION.min &&
      source.dockMagnification <= DOCK_MAGNIFICATION.max
        ? source.dockMagnification
        : DOCK_DEFAULTS.dockMagnification,
    dockMinimizeEffect: MINIMIZE_EFFECTS.includes(source.dockMinimizeEffect as MinimizeEffect)
      ? (source.dockMinimizeEffect as MinimizeEffect)
      : DOCK_DEFAULTS.dockMinimizeEffect,
    titleDoubleClick: TITLE_DOUBLE_CLICK_ACTIONS.includes(
      source.titleDoubleClick as TitleDoubleClick,
    )
      ? (source.titleDoubleClick as TitleDoubleClick)
      : DOCK_DEFAULTS.titleDoubleClick,
    dockAutoHide: source.dockAutoHide === true,
    dockBounce: source.dockBounce !== false,
    dockIndicators: source.dockIndicators !== false,
  };
}

export const usePreferencesStore = defineStore('settings', () => {
  const language = ref<Locale>(DEFAULT_LOCALE);
  watch(
    language,
    (value) => {
      activeLocale.value = value;
    },
    { immediate: true, flush: 'sync' },
  );
  const lockIdleTimeout = ref<number>(0);
  const holdSpaceToLock = ref(false);
  /**
   * 锁屏是否显示当前账号的头像。只对已登录用户有意义，随账号偏好一起同步。
   */
  const lockScreenAvatar = ref(false);
  /** 用户自定的名字；锁屏是否显示由 `lockScreenName` 决定。随账号偏好同步。 */
  const displayName = ref('');
  const lockScreenName = ref(false);
  /**
   * 生效时区（IANA 名）。空字符串表示跟随系统，默认即如此——
   * 这样默认值永远是「当前时区」，用户换时区后也不会被旧值钉住。
   */
  const timeZone = ref('');
  /** 结构化偏好：各功能通过这些键读写自己的同步数据。 */
  const structured = ref<Preferences>({});
  const linkOpenMode = ref<LinkOpenMode>('new-tab');
  const stageManager = ref(false);
  const stageAutoHide = ref(false);
  const uiFont = ref<UiFont>('system');
  const savedSize = ref<UiTextSize>('default');
  const draftSize = ref<UiTextSize>();
  const uiTextSize = computed(() => draftSize.value ?? savedSize.value);
  let sizeVersion = 0;
  const desktopScrollDirection = ref<DesktopScrollDirection>(DEFAULT_DESKTOP_SCROLL_DIRECTION);
  const savedDock = ref({ ...DOCK_DEFAULTS });
  const themeColor = ref<ThemeColor>('green');
  const appearance = ref<AppearanceMode>('system');
  const draftDock = ref<Partial<DockPreferences>>({});
  const dock = computed(() => ({ ...savedDock.value, ...draftDock.value }));
  const pendingKeys = ref<PreferenceKey[]>([]);
  const preferencePending = computed(() => pendingKeys.value.length > 0);
  const preferenceSyncCount = ref(0);
  const preferenceSyncing = computed(() => preferenceSyncCount.value > 0);
  const hydrated = ref(false);
  let storage: ScopedStorage | null = null;
  let controller = new AbortController();
  let revision: number | null = null;
  /** 三方合并的基准快照；为 null 时退回整份冲突处理。 */
  let syncedPreferences: Preferences | null = null;
  const preferenceConflict = ref<PreferencesEnvelope | null>(null);
  const preferenceError = ref(false);
  const resolvingPreferences = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let localQueue: Promise<void> = Promise.resolve();

  // 远端偏好是可选的：没有会话时 store 完全在本地工作。
  let remoteGetter: PreferencesGetter | null = null;
  let remoteSetter: PreferencesSetter | null = null;
  let isRemoteAllowed: (() => boolean) | null = null;
  // 写入串行化，避免两次快速编辑在服务端乱序落地。
  let remoteQueue: Promise<boolean> = Promise.resolve(true);

  function bindRemote(
    getter: PreferencesGetter,
    setter: PreferencesSetter,
    authenticated: () => boolean,
  ): void {
    remoteGetter = getter;
    remoteSetter = setter;
    isRemoteAllowed = authenticated;
  }

  function stopRemote(): void {
    clearTimeout(timer);
    preferenceConflict.value = null;
    preferenceError.value = false;
    resolvingPreferences.value = false;
    controller.abort();
    controller = new AbortController();
    remoteQueue = Promise.resolve(true);
    preferenceSyncCount.value = 0;
    draftDock.value = {};
  }

  function canUseRemote(): boolean {
    return remoteSetter !== null && (isRemoteAllowed === null || isRemoteAllowed());
  }

  function canUseRemoteGetter(): boolean {
    return remoteGetter !== null && canUseRemote();
  }

  function syncableValues(): Preferences {
    return {
      language: language.value,
      timeZone: timeZone.value,
      lockIdleTimeout: lockIdleTimeout.value,
      holdSpaceToLock: holdSpaceToLock.value,
      linkOpenMode: linkOpenMode.value,
      stageManager: stageManager.value,
      stageAutoHide: stageAutoHide.value,
      themeColor: themeColor.value,
      appearance: appearance.value,
      lockScreenAvatar: lockScreenAvatar.value,
      displayName: displayName.value,
      lockScreenName: lockScreenName.value,
      ...savedDock.value,
      ...structured.value,
    };
  }

  async function readStorage(target: ScopedStorage | null): Promise<PersistedSettings | null> {
    await localQueue;
    return target?.getJson<PersistedSettings>(LOGICAL_KEY) ?? Promise.resolve(null);
  }

  function restoreStorage(target: ScopedStorage | null, persisted: PersistedSettings | null): void {
    if (target !== storage) {
      ++sizeVersion;
      draftSize.value = undefined;
    }
    storage = target;
    savedSize.value = normalizeTextSize(persisted?.uiTextSize);
    uiFont.value = normalizeFont(persisted?.uiFont);
    themeColor.value = isThemeColor(persisted?.themeColor) ? persisted.themeColor : 'green';
    appearance.value = isAppearanceMode(persisted?.appearance) ? persisted.appearance : 'system';
    language.value = isLocale(persisted?.language) ? persisted.language : DEFAULT_LOCALE;
    lockIdleTimeout.value =
      typeof persisted?.lockIdleTimeout === 'number' && persisted.lockIdleTimeout >= 0
        ? persisted.lockIdleTimeout
        : 0;
    holdSpaceToLock.value = persisted?.holdSpaceToLock === true;
    lockScreenAvatar.value = persisted?.lockScreenAvatar === true;
    displayName.value = readDisplayName(persisted?.displayName);
    lockScreenName.value = persisted?.lockScreenName === true;
    timeZone.value = supportedTimeZone(persisted?.timeZone) ?? '';
    linkOpenMode.value = persisted?.linkOpenMode === 'same-tab' ? 'same-tab' : 'new-tab';
    stageManager.value = persisted?.stageManager === true;
    stageAutoHide.value = persisted?.stageAutoHide === true;
    desktopScrollDirection.value = normalizeDesktopScrollDirection(
      persisted?.desktopScrollDirection,
    );
    savedDock.value = readDock(persisted ?? {});
    structured.value = pickStructured(persisted ?? {});
    const storedPendingKeys = persisted?.pendingPreferenceKeys;
    pendingKeys.value = Array.isArray(storedPendingKeys)
      ? preferenceKeys.filter((key) => storedPendingKeys.includes(key))
      : [];
    revision = persisted?.revision ?? null;
    syncedPreferences = persisted?.syncedPreferences ?? null;
    hydrated.value = true;
  }

  function persist(
    change: PreferenceValues = {},
    updatePending: (keys: PreferenceKey[]) => PreferenceKey[] = (keys) => keys,
    remote?: PreferencesEnvelope,
  ): Promise<boolean> {
    const target = storage;
    const signal = controller.signal;
    const task = localQueue.then(async () => {
      if (signal.aborted || target !== storage) return false;
      const payload: PersistedSettings = {
        // 远端是完整快照；不能把此前本地的结构化字段混回已删除的键。
        ...(remote ? {} : syncableValues()),
        themeColor: themeColor.value,
        appearance: appearance.value,
        lockScreenAvatar: lockScreenAvatar.value,
        timeZone: timeZone.value,
        // 本地偏好：随每次写入一起落盘，但不出现在 `syncableValues()` 里。
        desktopScrollDirection: desktopScrollDirection.value,
        uiTextSize: savedSize.value,
        uiFont: uiFont.value,
        ...change,
        pendingPreferenceKeys: updatePending(pendingKeys.value),
        revision: remote ? remote.revision : revision,
        syncedPreferences: remote ? remote.preferences : (syncedPreferences ?? undefined),
      };
      await target?.setJson(LOGICAL_KEY, payload);
      if (!signal.aborted && target === storage) restoreStorage(target, payload);
      return true;
    });
    localQueue = task.then(
      () => {},
      () => {},
    );
    return task;
  }

  /**
   * 三方合并：以最后一次同步快照为基准，判断每个本地改动字段是否与远端冲突。
   * 只有同一字段两端都改了且值不同才返回冲突。
   */
  function planMerge(
    local: Preferences,
    remote: Preferences,
  ): { keepLocal: PreferenceValues; conflicts: PreferenceKey[] } {
    const keepLocal: Record<string, unknown> = {};
    const conflicts: PreferenceKey[] = [];
    const base = syncedPreferences;
    for (const key of pendingKeys.value) {
      const localValue = local[key];
      const remoteValue = remote[key];
      if (equal(localValue, remoteValue)) continue;
      // 没有基准时无法区分"远端也改了"，退回整份冲突处理。
      if (!base) {
        conflicts.push(key);
        continue;
      }
      if (equal(remoteValue, base[key])) {
        keepLocal[key] = localValue;
        continue;
      }
      if (equal(localValue, base[key])) continue;
      conflicts.push(key);
    }
    return { keepLocal: keepLocal as PreferenceValues, conflicts };
  }

  function showRemoteError(cause: unknown): void {
    const current =
      cause instanceof ApiError && cause.status === 409 && cause.code === 'revision_conflict'
        ? (cause.body as { current?: PreferencesEnvelope } | undefined)?.current
        : undefined;
    if (current) preferenceConflict.value = fromRemote(current);
    else preferenceError.value = true;
  }

  async function writePreferences(
    remote: PreferencesEnvelope,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (signal.aborted || !canUseRemote()) return false;
    const snapshot = syncableValues();
    const { dockPins, ...payload } = snapshot;
    if (dockPins) payload.dockPins = (dockPins as { pins: string[] }).pins;
    // PUT 替换整份文档。保留较新服务端认识、当前客户端尚不认识的字段。
    const extra = Object.fromEntries(
      Object.entries(remote.preferences).filter(
        ([key]) => !preferenceKeys.includes(key as PreferenceKey),
      ),
    );
    const saved = fromRemote(
      await remoteSetter!({ ...extra, ...payload }, remote.revision, signal),
    );
    // 等待 PUT 期间已经发起的本地持久化，不能用回执覆盖新输入。
    let pendingWrite;
    do {
      pendingWrite = localQueue;
      await pendingWrite;
    } while (pendingWrite !== localQueue);
    if (signal.aborted) return false;
    const latest = syncableValues();
    const keepLocal: PreferenceValues = {};
    let rejected = false;
    for (const key of pendingKeys.value) {
      const edited = !equal(snapshot[key], latest[key]);
      if (!edited && equal(snapshot[key], saved.preferences[key])) continue;
      if (!edited) rejected = true;
      Object.assign(keepLocal, { [key]: latest[key] });
    }
    await syncFromRemote(saved, keepLocal);
    if (signal.aborted) return false;
    preferenceConflict.value = null;
    // 旧服务端可能只保存部分字段却返回 200。使用现有失败提示和手动重试入口。
    preferenceError.value = rejected;
    return !rejected;
  }

  function queueRemote(operation: (signal: AbortSignal) => Promise<boolean>): Promise<boolean> {
    const signal = controller.signal;
    preferenceSyncCount.value++;
    const task = remoteQueue
      .then(async () => {
        await localQueue;
        if (signal.aborted || !canUseRemoteGetter()) return false;
        try {
          return await operation(signal);
        } catch (cause) {
          if (!signal.aborted) showRemoteError(cause);
          return false;
        }
      })
      .finally(() => {
        if (!signal.aborted) preferenceSyncCount.value--;
      });
    remoteQueue = task;
    return task;
  }

  async function saveChange(change: PreferenceValues): Promise<boolean> {
    const signal = controller.signal;
    // 离线时仍在已知账号的分区记录待同步项，游客和纯本地选项除外。
    const changes = storage?.scope.userId ? preferenceKeys.filter((key) => key in change) : [];
    const saved = await persist(change, (keys) => [...new Set([...keys, ...changes])]);
    if (!signal.aborted && canUseRemote() && pendingKeys.value.length > 0) {
      clearTimeout(timer);
      timer = setTimeout(() => void pullRemote(), 250);
    }
    return saved;
  }

  /**
   * 在本地应用账号偏好。只读取已知键并逐一做严格类型检查；
   * 未知键和格式错误的值会被丢弃。值直接赋给 ref，不经过 setter，
   * 从而避免“远端 → 本地 → 远端”的循环。
   */
  async function syncFromRemote(
    remote: PreferencesEnvelope,
    keepLocal: PreferenceValues = {},
  ): Promise<void> {
    const { preferences } = remote;
    const change: PreferenceValues = {
      language: isLocale(preferences.language) ? preferences.language : DEFAULT_LOCALE,
      timeZone:
        supportedTimeZone(
          typeof preferences.timeZone === 'string' ? preferences.timeZone : undefined,
        ) ?? '',
      lockIdleTimeout:
        typeof preferences.lockIdleTimeout === 'number' &&
        Number.isInteger(preferences.lockIdleTimeout) &&
        preferences.lockIdleTimeout >= 0
          ? preferences.lockIdleTimeout
          : 0,
      holdSpaceToLock: preferences.holdSpaceToLock === true,
      linkOpenMode: preferences.linkOpenMode === 'same-tab' ? 'same-tab' : 'new-tab',
      stageManager: preferences.stageManager === true,
      stageAutoHide: preferences.stageAutoHide === true,
      themeColor: isThemeColor(preferences.themeColor) ? preferences.themeColor : 'green',
      appearance: isAppearanceMode(preferences.appearance) ? preferences.appearance : 'system',
      lockScreenAvatar: preferences.lockScreenAvatar === true,
      displayName: readDisplayName(preferences.displayName),
      lockScreenName: preferences.lockScreenName === true,
      ...readDock(preferences),
    };
    const cleanStructured = pickStructured(preferences);
    const synced = { ...preferences };
    for (const key of structuredKeys) if (!(key in cleanStructured)) delete synced[key];
    const keepKeys = Object.keys(keepLocal) as PreferenceKey[];
    await persist({ ...change, ...cleanStructured, ...keepLocal }, () => keepKeys, {
      ...remote,
      preferences: synced,
    });
  }

  function pullRemote(): Promise<boolean> {
    return queueRemote(async (signal) => {
      if (preferenceConflict.value) return false;
      const remote = fromRemote(await remoteGetter!(signal));
      if (signal.aborted) return false;
      let pendingWrite;
      do {
        pendingWrite = localQueue;
        await pendingWrite;
      } while (pendingWrite !== localQueue);
      if (signal.aborted || !canUseRemote()) return false;
      if (pendingKeys.value.length === 0) {
        await syncFromRemote(remote);
        if (signal.aborted) return false;
        preferenceError.value = false;
        return true;
      }
      if (remote.revision !== (revision ?? 0)) {
        const current = syncableValues();
        if (pendingKeys.value.every((key) => equal(current[key], remote.preferences[key]))) {
          await syncFromRemote(remote);
          preferenceError.value = false;
          return true;
        }
        const merge = planMerge(current, remote.preferences);
        // 结构化偏好两端都改时保留本地并写回，不进入人工冲突选择；
        // 木鱼计数按幂等合并处理，避免一端覆盖另一端。
        for (const key of merge.conflicts) {
          if (key === 'woodenFish')
            Object.assign(merge.keepLocal, {
              [key]: mergeWoodenFish(current[key], remote.preferences[key]),
            });
          else if ((structuredKeys as readonly string[]).includes(key))
            Object.assign(merge.keepLocal, { [key]: current[key] });
        }
        merge.conflicts = merge.conflicts.filter(
          (key) => !(structuredKeys as readonly string[]).includes(key),
        );
        if (merge.conflicts.length > 0) {
          preferenceConflict.value = remote;
          return false;
        }
        // 合并与基线在一次本地写入中提交，避免中途刷新或后续输入被覆盖。
        await syncFromRemote(remote, merge.keepLocal);
        if (signal.aborted) return false;
        if (Object.keys(merge.keepLocal).length === 0) {
          preferenceError.value = false;
          return true;
        }
      }
      return writePreferences(remote, signal);
    });
  }

  async function resolvePreferences(useLocal: boolean): Promise<boolean> {
    if (!preferenceConflict.value || resolvingPreferences.value) return false;
    const signal = controller.signal;
    resolvingPreferences.value = true;
    try {
      return await queueRemote(async (currentSignal) => {
        const remote = preferenceConflict.value;
        if (!remote) return false;
        if (useLocal) return writePreferences(remote, currentSignal);
        await syncFromRemote(remote);
        preferenceConflict.value = null;
        preferenceError.value = false;
        return true;
      });
    } finally {
      if (!signal.aborted) resolvingPreferences.value = false;
    }
  }

  async function setLanguage(next: Locale): Promise<void> {
    await saveChange({ language: next });
  }

  async function setLockIdleTimeout(seconds: number): Promise<void> {
    await saveChange({ lockIdleTimeout: Math.max(0, seconds) });
  }

  async function setHoldSpaceToLock(enabled: boolean): Promise<void> {
    await saveChange({ holdSpaceToLock: enabled });
  }

  function setLockScreenAvatar(enabled: boolean): Promise<boolean> {
    return saveChange({ lockScreenAvatar: enabled });
  }

  function setDisplayName(value: string): Promise<boolean> {
    return saveChange({ displayName: value.trim().slice(0, DISPLAY_NAME_MAX_LENGTH) });
  }

  function setLockScreenName(enabled: boolean): Promise<boolean> {
    return saveChange({ lockScreenName: enabled });
  }

  /** 空值或非法值回落到「跟随系统」。 */
  function setTimeZone(zone: string): Promise<boolean> {
    return saveChange({ timeZone: supportedTimeZone(zone) ?? '' });
  }

  function readExtra<T>(key: StructuredKey): T | undefined {
    return structured.value[key] as T | undefined;
  }

  function writeExtra<T>(key: StructuredKey, value: T): Promise<boolean> {
    if (key === 'dockPins' && !validStructured(key, value)) return Promise.resolve(false);
    return saveChange({ [key]: value } as PreferenceValues);
  }

  async function setLinkOpenMode(mode: LinkOpenMode): Promise<void> {
    await saveChange({ linkOpenMode: mode });
  }

  function setStageManager(enabled: boolean): Promise<boolean> {
    return saveChange({ stageManager: enabled });
  }

  function setStageAutoHide(enabled: boolean): Promise<boolean> {
    return saveChange({ stageAutoHide: enabled });
  }

  // 预览与已保存值分开，其他偏好写入时不能带上尚未成功的字号。
  async function setUiTextSize(value: UiTextSize) {
    const version = ++sizeVersion;
    const size = normalizeTextSize(value);
    draftSize.value = size;
    try {
      return await persist({ uiTextSize: size });
    } catch (error) {
      if (version === sizeVersion) throw error;
      return false;
    } finally {
      if (version === sizeVersion) draftSize.value = undefined;
    }
  }

  /** 只落本地：不进入同步键，也不产生 pending 或远端 revision 变化。 */
  function setDesktopScrollDirection(value: DesktopScrollDirection): Promise<boolean> {
    return persist({ desktopScrollDirection: normalizeDesktopScrollDirection(value) });
  }

  function previewDock(draft: Partial<DockPreferences> | null): void {
    draftDock.value = draft ? { ...draftDock.value, ...draft } : {};
  }

  function clearDockPreview(key: keyof DockPreferences, value: number): void {
    if (draftDock.value[key] === value) delete draftDock.value[key];
  }

  function setDock<K extends keyof DockPreferences>(
    key: K,
    value: DockPreferences[K],
  ): Promise<boolean> {
    return saveChange({ [key]: value });
  }

  function t(key: string, params?: Record<string, string | number>): string {
    return translate(language.value, key, params);
  }

  return {
    language,
    themeColor,
    setThemeColor: (color: ThemeColor) => saveChange({ themeColor: color }),
    appearance,
    flushLocalWrites: () => localQueue,
    setAppearance: (mode: AppearanceMode) => saveChange({ appearance: mode }),
    lockIdleTimeout,
    holdSpaceToLock,
    lockScreenAvatar,
    displayName,
    lockScreenName,
    timeZone,
    linkOpenMode,
    stageManager,
    stageAutoHide,
    desktopScrollDirection,
    setDesktopScrollDirection,
    uiTextSize,
    uiFont,
    setUiTextSize,
    setUiFont: (value: UiFont) => persist({ uiFont: normalizeFont(value) }),
    dock,
    setDock,
    previewingDockMagnification: computed(() => draftDock.value.dockMagnification !== undefined),
    previewDock,
    clearDockPreview,
    preferencePending,
    preferenceSyncing,
    hydrated,
    preferenceConflict,
    preferenceDifferences: computed(() => {
      const remote = preferenceConflict.value?.preferences;
      if (!remote) return [];
      const local = syncableValues();
      return preferenceKeys
        .filter((key) => !equal(local[key], remote[key]))
        .map((key) => ({
          key,
          local: local[key],
          cloud: remote[key],
        }));
    }),
    preferenceError,
    resolvingPreferences,
    resolvePreferences,
    readStorage,
    restoreStorage,
    stopRemote,
    bindRemote,
    pullRemote,
    setLanguage,
    setLockIdleTimeout,
    setHoldSpaceToLock,
    setLockScreenAvatar,
    setDisplayName,
    setLockScreenName,
    setTimeZone,
    readExtra,
    writeExtra,
    setLinkOpenMode,
    setStageManager,
    setStageAutoHide,
    t,
  };
});
